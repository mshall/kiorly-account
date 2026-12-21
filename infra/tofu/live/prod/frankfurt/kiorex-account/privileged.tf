# Privileged staff pool with required MFA. OFF until someone turns it on and applies it on purpose.
variable "privileged_pool_enabled" {
  description = "Create the privileged staff user pool (MFA required)."
  type        = bool
  default     = false
}

module "identity_privileged" {
  count  = var.privileged_pool_enabled ? 1 : 0
  source = "../../../../modules/aws/identity-privileged"

  name          = "${local.name}-privileged"
  prefix_domain = "${local.name}-privileged"
  clients = {
    "kiorly-ops" = { callback_urls = local.clients["kiorly-ops"].callback_urls, logout_urls = local.clients["kiorly-ops"].logout_urls }
  }
  deletion_protection = var.deletion_protection
  log_retention_days  = var.log_retention_days
  tags                = local.tags
}

output "privileged_issuer" {
  description = "Issuer URL of the privileged staff pool (OIDC_PRIVILEGED_ISSUER); null when the pool is off."
  value       = one(module.identity_privileged[*].issuer)
}
