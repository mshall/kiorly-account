output "issuer" {
  description = "Set as OIDC_PRIVILEGED_ISSUER on the platform API."
  value       = "https://cognito-idp.${data.aws_region.current.region}.amazonaws.com/${aws_cognito_user_pool.this.id}"
}

output "user_pool_id" {
  description = "Id of the privileged staff user pool."
  value       = aws_cognito_user_pool.this.id
}

output "client_ids" {
  description = "App client ids of the privileged pool, keyed by client."
  value       = { for k, c in aws_cognito_user_pool_client.this : k => c.id }
}

output "hosted_url" {
  description = "Hosted sign-in URL of the privileged pool."
  value       = "https://${var.prefix_domain}.auth.${data.aws_region.current.region}.amazoncognito.com"
}
