# Remote state in S3 so it never gets lost.
terraform {
  backend "s3" {
    bucket       = "cognotik-terraform-state"
    key          = "temple8.cognotik.com/terraform.tfstate"
    region       = "us-east-1"
    encrypt      = true
    use_lockfile = true
  }
}
