# Privileged staff user pool (founder decision, 10 Dec 2026). Separate from the patient pool because MFA is REQUIRED here for every sign-in:
#  - mfa_configuration = ON, authenticator app (TOTP) only; password first factor; no custom auth, no passwordless, no federation, no remembered devices
#  - accounts are created by an administrator only
# Only because of those four properties may the pre-token trigger state that a sign-in used MFA. Changing any of them makes the claim false.
# The platform honours kiorex:acr / kiorex:amr from this pool's issuer only (OIDC_PRIVILEGED_ISSUER).

data "aws_region" "current" {}

resource "aws_iam_role" "fn" {
  name = "${var.name}-idp-triggers"
  assume_role_policy = jsonencode({
    Version   = "2012-10-17"
    Statement = [{ Effect = "Allow", Action = "sts:AssumeRole", Principal = { Service = "lambda.amazonaws.com" } }]
  })
  tags = var.tags
}

resource "aws_iam_role_policy_attachment" "fn_logs" {
  role       = aws_iam_role.fn.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole"
}

data "archive_file" "pre_token" {
  type        = "zip"
  output_path = "${path.module}/.tmp/${var.name}-pre-token-generation.zip"
  source {
    filename = "index.js"
    content  = <<-EOT
      // Every sign-in of this pool passed TOTP (mfa_configuration ON), so the MFA claims are true here. auth_time stays Cognito's own,
      // so a refreshed token does not become "fresh" again. Never copy this into a pool where MFA is optional.
      exports.handler = async (event) => {
        const a = event.request.userAttributes || {};
        const roles = String(a["custom:kx_roles"] || "").split(",").map((s) => s.trim()).filter(Boolean);
        const claims = { kx_roles: roles, "kiorex:acr": "urn:kiorex:acr:mfa", "kiorex:amr": ["mfa"], aud: "kiorex-api" };
        if (a.email) claims.email = a.email;
        if (a.name) claims.name = a.name;
        event.response = {
          claimsAndScopeOverrideDetails: {
            idTokenGeneration: { claimsToAddOrOverride: claims },
            accessTokenGeneration: { claimsToAddOrOverride: claims },
          },
        };
        return event;
      };
    EOT
  }
}

resource "aws_cloudwatch_log_group" "fn" {
  name              = "/aws/lambda/${var.name}-pre-token-generation"
  retention_in_days = var.log_retention_days
  tags              = var.tags
}

resource "aws_lambda_function" "pre_token" {
  function_name    = "${var.name}-pre-token-generation"
  role             = aws_iam_role.fn.arn
  runtime          = "nodejs24.x"
  handler          = "index.handler"
  filename         = data.archive_file.pre_token.output_path
  source_code_hash = data.archive_file.pre_token.output_base64sha256
  timeout          = 5
  memory_size      = 128
  tags             = var.tags
  depends_on       = [aws_cloudwatch_log_group.fn, aws_iam_role_policy_attachment.fn_logs]
}

resource "aws_cognito_user_pool" "this" {
  name                     = var.name
  user_pool_tier           = "ESSENTIALS" # required for Pre token generation V2_0
  username_attributes      = ["email"]
  auto_verified_attributes = ["email"]
  mfa_configuration        = "ON"
  deletion_protection      = var.deletion_protection ? "ACTIVE" : "INACTIVE"

  software_token_mfa_configuration {
    enabled = true
  }

  admin_create_user_config {
    allow_admin_create_user_only = true
  }

  password_policy {
    minimum_length                   = 14
    require_lowercase                = true
    require_uppercase                = true
    require_numbers                  = true
    require_symbols                  = true
    temporary_password_validity_days = 1
  }

  # A lost authenticator is reset by an administrator, never by email self-recovery.
  account_recovery_setting {
    recovery_mechanism {
      name     = "admin_only"
      priority = 1
    }
  }

  schema {
    name                     = "kx_roles"
    attribute_data_type      = "String"
    developer_only_attribute = false
    required                 = false
    mutable                  = true
    string_attribute_constraints {
      min_length = 0
      max_length = 512
    }
  }

  lambda_config {
    pre_token_generation_config {
      lambda_arn     = aws_lambda_function.pre_token.arn
      lambda_version = "V2_0"
    }
  }

  tags = var.tags

  lifecycle {
    ignore_changes = [schema] # Cognito schema is immutable after creation
  }
}

resource "aws_lambda_permission" "cognito" {
  statement_id  = "AllowCognito-pre-token-generation"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.pre_token.function_name
  principal     = "cognito-idp.amazonaws.com"
  source_arn    = aws_cognito_user_pool.this.arn
}

resource "aws_cognito_resource_server" "api" {
  identifier   = var.resource_server_identifier
  name         = "Kiorly Passport (privileged)"
  user_pool_id = aws_cognito_user_pool.this.id
  scope {
    scope_name        = "access"
    scope_description = "Access the Kiorly API as the signed-in staff member"
  }
}

resource "aws_cognito_user_pool_client" "this" {
  for_each     = var.clients
  name         = each.key
  user_pool_id = aws_cognito_user_pool.this.id

  generate_secret                      = false
  allowed_oauth_flows_user_pool_client = true
  allowed_oauth_flows                  = ["code"] # authorization code + PKCE
  allowed_oauth_scopes                 = ["openid", "profile", "email", "${var.resource_server_identifier}/access"]
  supported_identity_providers         = ["COGNITO"] # never add a federated provider: federated sign-ins skip Cognito MFA
  callback_urls                        = each.value.callback_urls
  logout_urls                          = each.value.logout_urls
  explicit_auth_flows                  = ["ALLOW_REFRESH_TOKEN_AUTH"]
  prevent_user_existence_errors        = "ENABLED"
  enable_token_revocation              = true

  access_token_validity  = var.access_token_seconds
  id_token_validity      = var.access_token_seconds
  refresh_token_validity = var.refresh_token_days
  token_validity_units {
    access_token  = "seconds"
    id_token      = "seconds"
    refresh_token = "days"
  }

  depends_on = [aws_cognito_resource_server.api]
}

resource "aws_cognito_user_pool_domain" "this" {
  domain       = var.prefix_domain
  user_pool_id = aws_cognito_user_pool.this.id
}
