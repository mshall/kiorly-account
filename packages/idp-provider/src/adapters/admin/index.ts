export * from './types.js';
export * from './synthetic-guard.js';
export * from './cognito-admin.js';
export * from './keycloak-admin.js';

import type { IdpBackendKind } from '../../types.js';
import {
  createCognitoIsolatedAdminClient,
  type CognitoIsolatedAdminOptions,
} from './cognito-admin.js';
import {
  createKeycloakIsolatedAdminClient,
  type KeycloakIsolatedAdminOptions,
} from './keycloak-admin.js';
import type { IsolatedAdminClient } from './types.js';

export function createIsolatedAdminClient(
  kind: IdpBackendKind,
  opts: CognitoIsolatedAdminOptions | KeycloakIsolatedAdminOptions,
): IsolatedAdminClient {
  if (kind === 'cognito') {
    return createCognitoIsolatedAdminClient(opts as CognitoIsolatedAdminOptions);
  }
  return createKeycloakIsolatedAdminClient(opts as KeycloakIsolatedAdminOptions);
}
