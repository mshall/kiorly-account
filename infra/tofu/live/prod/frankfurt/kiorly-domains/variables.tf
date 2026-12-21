variable "cloudfront_targets" {
  description = "CloudFront distributions (domain name and hosted zone id) that the alias records point at, keyed by host."
  type = map(object({
    domain_name = string
    zone_id     = string
  }))
  default = {}
}

variable "apprunner_domains" {
  description = "App Runner default domains that the alias records point at, keyed by host."
  type        = map(string)
  default     = {}
}
