import type { IdpBackendKind } from '../types.js';
import type { IdpProviderAdapter } from '../contracts.js';
import { CognitoAdapter, createCognitoAdapter, type CognitoAdapterOptions } from './cognito.js';
import { KeycloakAdapter, createKeycloakAdapter, type KeycloakAdapterOptions } from './keycloak.js';

export { CognitoAdapter, createCognitoAdapter, type CognitoAdapterOptions };
export { KeycloakAdapter, createKeycloakAdapter, type KeycloakAdapterOptions };
export * from './admin/index.js';

export function createIdpAdapter(
  kind: IdpBackendKind,
  opts: CognitoAdapterOptions | KeycloakAdapterOptions,
): IdpProviderAdapter {
  if (kind === 'cognito') return createCognitoAdapter(opts as CognitoAdapterOptions);
  return createKeycloakAdapter(opts as KeycloakAdapterOptions);
}
