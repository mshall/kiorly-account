# Client coverage (generated from config/idp.json)

Generated 2026-12-13. Clients: **14**. One row per client × environment. This table is inventory, not verify evidence.

| client | env | type | grants | pkce | redirects | post-logout | backchannel | notes |
|---|---|---|---|---|---|---|---|---|
| kiorly-web | local | public | authorization_code,refresh_token | S256 | http://localhost:5180/auth/callback | http://localhost:5180/ | http://localhost:4000/api/v1/auth/backchannel-logout | dev-idp |
| kiorly-web | staging | public | authorization_code,refresh_token | S256 | TODO_NEEDS_HUMAN | — | TODO_NEEDS_HUMAN | callbacks incomplete |
| kiorly-web | production | public | authorization_code,refresh_token | S256 | https://kiorly.com/auth/callback | https://kiorly.com/ | TODO_NEEDS_HUMAN: Kiorly API URL (api.kiorly.com?) per KX-19 | callbacks incomplete |
| kiorly-widget | local | public | authorization_code | S256 | http://localhost:4000/v1/embed/auth/callback | — | — | dev-idp |
| kiorly-widget | staging | public | authorization_code | S256 | https://book.staging.kiorly.com/v1/embed/auth/callback | — | — | registered in idp.json |
| kiorly-widget | production | public | authorization_code | S256 | https://book.kiorly.com/v1/embed/auth/callback | — | — | registered in idp.json |
| kiorly-ops | local | public | authorization_code,refresh_token | S256 | http://localhost:5181/auth/callback | http://localhost:5181/ | http://localhost:4000/api/v1/auth/backchannel-logout | dev-idp |
| kiorly-ops | staging | public | authorization_code,refresh_token | S256 | TODO_NEEDS_HUMAN | — | TODO_NEEDS_HUMAN | callbacks incomplete |
| kiorly-ops | production | public | authorization_code,refresh_token | S256 | TODO_NEEDS_HUMAN: ops.kiorly.com callback | — | TODO_NEEDS_HUMAN | callbacks incomplete |
| kiorly-mobile | local | public/native | authorization_code,refresh_token | S256 | kiorex://auth/callback; http://localhost:8081/auth/callback | kiorex://auth/logout; http://localhost:8081/ | http://localhost:4000/api/v1/auth/backchannel-logout | dev-idp |
| kiorly-mobile | staging | public/native | authorization_code,refresh_token | S256 | kiorex://auth/callback | — | TODO_NEEDS_HUMAN | callbacks incomplete |
| kiorly-mobile | production | public/native | authorization_code,refresh_token | S256 | kiorex://auth/callback | — | TODO_NEEDS_HUMAN | callbacks incomplete |
| kiorly | local | public/native | authorization_code,refresh_token | S256 | kiorly://auth/callback; exp+kiorly://auth/callback; http://localhost:8082/auth/callback | kiorly://auth/logout; exp+kiorly://auth/logout; http://localhost:8082/ | — | dev-idp |
| kiorly | staging | public/native | authorization_code,refresh_token | S256 | kiorly://auth/callback | kiorly://auth/logout | — | registered in idp.json |
| kiorly | production | public/native | authorization_code,refresh_token | S256 | kiorly://auth/callback | kiorly://auth/logout | — | registered in idp.json |
| kiorly-team | local | public/native | authorization_code,refresh_token | S256 | kiorlyteam://auth/callback; exp+kiorly-team://auth/callback; http://localhost:8082/auth/callback | kiorlyteam://auth/logout; exp+kiorly-team://auth/logout; http://localhost:8082/ | — | dev-idp |
| kiorly-team | staging | public/native | authorization_code,refresh_token | S256 | kiorlyteam://auth/callback | kiorlyteam://auth/logout | — | registered in idp.json |
| kiorly-team | production | public/native | authorization_code,refresh_token | S256 | kiorlyteam://auth/callback | kiorlyteam://auth/logout | — | registered in idp.json |
| kiorly-passport-web | local | public | authorization_code,refresh_token | S256 | http://localhost:4400/account/callback | http://localhost:4400/account | — | dev-idp |
| kiorly-passport-web | staging | public | authorization_code,refresh_token | S256 | TODO_NEEDS_HUMAN | — | — | callbacks incomplete |
| kiorly-passport-web | production | public | authorization_code,refresh_token | S256 | https://account.kiorly.com/account/callback | https://account.kiorly.com/account | — | registered in idp.json |
| kiorly-clinic | local | confidential | authorization_code,refresh_token | S256 | http://localhost:5174/auth/kiorly/callback; http://localhost:5184/auth/kiorly/callback | http://localhost:5174/; http://localhost:5184/; http://localhost:5194/signin; http://127.0.0.1:5194/signin | http://localhost:3010/api/v1/auth/kiorly/backchannel-logout | dev-idp |
| kiorly-clinic | staging | confidential | authorization_code,refresh_token | S256 | https://clinic.staging.kiorly.com/auth/kiorly/callback; https://nurse.staging.kiorly.com/auth/kiorly/callback | https://clinic.staging.kiorly.com/; https://nurse.staging.kiorly.com/; https://www.staging.kiorly.com/signin | https://api.clinic.staging.kiorly.com/api/v1/auth/kiorly/backchannel-logout | registered in idp.json |
| kiorly-clinic | production | confidential | authorization_code,refresh_token | S256 | https://clinic.kiorly.com/auth/kiorly/callback; https://nurse.kiorly.com/auth/kiorly/callback; https://app.kiorly.com/auth/kiorly/callback | https://clinic.kiorly.com/; https://nurse.kiorly.com/; https://app.kiorly.com/; https://www.kiorly.com/signin | https://api.clinic.kiorly.com/api/v1/auth/kiorly/backchannel-logout | registered in idp.json |
| kiorly-pharmacy-web | local | public | authorization_code | S256 | http://localhost:5192/auth/callback; http://127.0.0.1:5192/auth/callback | http://localhost:5192/; http://127.0.0.1:5192/; http://localhost:5194/signin; http://127.0.0.1:5194/signin | http://localhost:3100/api/v1/auth/oidc/backchannel-logout | dev-idp |
| kiorly-pharmacy-web | staging | public | authorization_code | S256 | https://pharmacy.staging.kiorly.com/auth/callback | https://pharmacy.staging.kiorly.com/; https://www.staging.kiorly.com/signin | https://api.pharmacy.staging.kiorly.com/api/v1/auth/oidc/backchannel-logout | registered in idp.json |
| kiorly-pharmacy-web | production | public | authorization_code | S256 | https://pharmacy.kiorly.com/auth/callback | https://pharmacy.kiorly.com/; https://www.kiorly.com/signin | https://api.pharmacy.kiorly.com/api/v1/auth/oidc/backchannel-logout | registered in idp.json |
| kiorly-lab-web | local | public | authorization_code | S256 | http://localhost:5193/auth/callback; http://127.0.0.1:5193/auth/callback | http://localhost:5193/; http://127.0.0.1:5193/; http://localhost:5194/signin; http://127.0.0.1:5194/signin | http://localhost:3200/api/v1/auth/oidc/backchannel-logout | dev-idp |
| kiorly-lab-web | staging | public | authorization_code | S256 | https://lab.staging.kiorly.com/auth/callback | https://lab.staging.kiorly.com/; https://www.staging.kiorly.com/signin | https://api.lab.staging.kiorly.com/api/v1/auth/oidc/backchannel-logout | registered in idp.json |
| kiorly-lab-web | production | public | authorization_code | S256 | https://lab.kiorly.com/auth/callback | https://lab.kiorly.com/; https://www.kiorly.com/signin | https://api.lab.kiorly.com/api/v1/auth/oidc/backchannel-logout | registered in idp.json |
| kiorly-radiology-web | local | public | authorization_code | S256 | http://localhost:4600/app/; http://127.0.0.1:4600/app/ | http://localhost:4600/app/; http://127.0.0.1:4600/app/ | — | dev-idp |
| kiorly-radiology-web | staging | public | authorization_code | S256 | TODO_NEEDS_HUMAN: hosted test Radiology URL + /app/ | — | — | callbacks incomplete |
| kiorly-radiology-web | production | public | authorization_code | S256 | TODO_NEEDS_HUMAN: production Radiology URL + /app/ | — | — | callbacks incomplete |
| kiorly-dental-web | local | public | authorization_code | S256 | http://localhost:4700/app/; http://127.0.0.1:4700/app/ | http://localhost:4700/app/; http://127.0.0.1:4700/app/ | — | dev-idp |
| kiorly-dental-web | staging | public | authorization_code | S256 | TODO_NEEDS_HUMAN: hosted test Dental URL + /app/ | — | — | callbacks incomplete |
| kiorly-dental-web | production | public | authorization_code | S256 | TODO_NEEDS_HUMAN: production Dental URL + /app/ | — | — | callbacks incomplete |
| kiorly-home | local | public | authorization_code | S256 | http://localhost:5194/signin/callback; http://127.0.0.1:5194/signin/callback | http://localhost:5194/signin; http://127.0.0.1:5194/signin | — | dev-idp |
| kiorly-home | staging | public | authorization_code | S256 | https://www.staging.kiorly.com/signin/callback | https://www.staging.kiorly.com/signin | — | registered in idp.json |
| kiorly-home | production | public | authorization_code | S256 | https://www.kiorly.com/signin/callback | https://www.kiorly.com/signin | — | registered in idp.json |
| kiorly-platform-service | local | confidential | client_credentials | S256 | — | — | — | dev-idp |
| kiorly-platform-service | staging | confidential | client_credentials | S256 | — | — | — | registered in idp.json |
| kiorly-platform-service | production | confidential | client_credentials | S256 | — | — | — | registered in idp.json |
