export function isDevPasswordProvisioningEnabled(env = process.env) {
  return env.NODE_ENV === 'development' && env.ALLOW_DEV_PASSWORD_PROVISIONING === 'true';
}

export function validateProvisioningEnvironment(env = process.env) {
  if (env.ALLOW_DEV_PASSWORD_PROVISIONING === 'true' && env.NODE_ENV !== 'development') {
    throw new Error('ALLOW_DEV_PASSWORD_PROVISIONING may only be enabled when NODE_ENV=development');
  }
}
