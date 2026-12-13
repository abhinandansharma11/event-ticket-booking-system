/** How access tokens are signed and how long they stay valid; supplied from the environment. */
export interface AuthSettings {
  jwtSecret: string;
  jwtExpiresInSeconds: number;
}
