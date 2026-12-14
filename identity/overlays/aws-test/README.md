# AWS TEST overlay (hosted Keycloak)

- Account allowlist: `990597228737`
- Region allowlist: `eu-central-1`
- Public product URLs stay `https://test.kiorly.com` and `https://business.test.kiorly.com`
- Candidate issuer origin: `https://account.test.kiorly.com` (must not collide with Passport UI `https://passport.test.kiorly.com`)
- Reuse existing kx-test ECS/EKS/ALB/ACM/Secrets — do not mint a new paid cluster from this overlay
- `productionDataAllowed: false`
- Huawei is forbidden here

Apply: `npm run identity -- deploy --env test --market EG` after the operator’s TEST deploy role is available. This agent session: **BLOCKED** (no authorized identity deploy role).
