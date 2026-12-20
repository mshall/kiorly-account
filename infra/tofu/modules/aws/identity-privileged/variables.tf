variable "name" {
  description = "Name prefix (e.g. kiorly-account-staging-privileged)."
  type        = string
}

variable "prefix_domain" {
  description = "Cognito prefix domain of the privileged sign-in."
  type        = string
}

variable "resource_server_identifier" {
  description = "OAuth resource server identifier (same audience concept as the main pool)."
  type        = string
  default     = "kiorly-api"
}

variable "clients" {
  description = "Public PKCE app clients that privileged staff sign in with (the ops console)."
  type = map(object({
    callback_urls = list(string)
    logout_urls   = optional(list(string), [])
  }))
}

variable "access_token_seconds" {
  type    = number
  default = 900
}

variable "refresh_token_days" {
  description = "Short on purpose: privileged staff sign in again every day."
  type        = number
  default     = 1
}

variable "deletion_protection" {
  type    = bool
  default = true
}

variable "log_retention_days" {
  type    = number
  default = 90
}

variable "tags" {
  type    = map(string)
  default = {}
}
