import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, existsSync, openSync, closeSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';

export const AUTH_TEST_PROJECT = 'assurapay-auth-cert';
export const AUTH_TEST_PORTS = { api: 60211, database: 60212, mailbox: 60214, smtp: 60215 };
const directory = path.resolve('artifacts/auth-test-stack');
const configuration = path.join(directory, 'supabase');
const tls = path.join(directory, 'tls');
const quote = value => JSON.stringify(value);

export function authTestConfiguration(certDirectory) {
  return `project_id = "${AUTH_TEST_PROJECT}"
[api]
enabled = true
port = ${AUTH_TEST_PORTS.api}
schemas = ["public"]
extra_search_path = ["public", "extensions"]
[api.tls]
enabled = true
cert_path = ${quote(path.relative(configuration, path.join(certDirectory, 'localhost.crt')).replaceAll('\\', '/'))}
key_path = ${quote(path.relative(configuration, path.join(certDirectory, 'localhost.key')).replaceAll('\\', '/'))}
[db]
port = ${AUTH_TEST_PORTS.database}
shadow_port = 60210
major_version = 17
[db.seed]
enabled = false
[db.pooler]
enabled = false
[realtime]
enabled = false
[studio]
enabled = false
[local_smtp]
enabled = true
port = ${AUTH_TEST_PORTS.mailbox}
smtp_port = ${AUTH_TEST_PORTS.smtp}
[storage]
enabled = false
[analytics]
enabled = false
[edge_runtime]
enabled = false
[auth]
enabled = true
site_url = "http://localhost:3100"
additional_redirect_urls = ["http://localhost:3100/**", "http://localhost:3000/**"]
jwt_expiry = 900
enable_signup = true
enable_anonymous_sign_ins = false
[auth.email]
enable_signup = true
enable_confirmations = true
double_confirm_changes = true
max_frequency = "1s"
otp_expiry = 600
[auth.email.template.recovery]
subject = "Reset your AssuraPay password"
content_path = "./recovery.html"
[auth.rate_limit]
email_sent = 10000
sign_in_sign_ups = 10000
token_verifications = 10000
token_refresh = 10000
`;
}

function command(binary, args, options = {}) {
  const result = spawnSync(binary, args, { encoding: 'utf8', ...options });
  if (result.error || result.status !== 0) throw new Error('AUTH_TEST_STACK_COMMAND_FAILED: ' + path.basename(binary));
  return result.stdout;
}

export function isolatedAuthEnvironment(status, inherited = process.env) {
  const url = new URL(status.API_URL ?? status.api_url ?? '');
  const key = status.PUBLISHABLE_KEY ?? status.publishable_key;
  if (url.protocol !== 'https:' || !['localhost', '127.0.0.1'].includes(url.hostname) || url.port !== String(AUTH_TEST_PORTS.api) || !key?.startsWith('sb_publishable_'))
    throw new Error('ISOLATED_AUTH_CONFIGURATION_REQUIRED');
  return { ...inherited,
    ASSURAPAY_E2E_SUPABASE_URL: url.origin,
    ASSURAPAY_E2E_SUPABASE_PUBLISHABLE_KEY: key,
    ASSURAPAY_E2E_MAILPIT_URL: `http://127.0.0.1:${AUTH_TEST_PORTS.mailbox}`,
    NODE_EXTRA_CA_CERTS: path.join(tls, 'localhost.crt'),
    SUPABASE_URL: url.origin, SUPABASE_PUBLISHABLE_KEY: key, SUPABASE_PROJECT_REF: '', VERCEL_ENV: '',
    VITE_SUPABASE_URL: '', VITE_SUPABASE_PUBLISHABLE_KEY: '', NEXT_PUBLIC_SUPABASE_URL: '', NEXT_PUBLIC_SUPABASE_ANON_KEY: '',
    APP_BASE_URL: 'http://localhost:3100', ASSURAPAY_APP_URL: 'http://localhost:3100',
    PAYMENT_PROVIDER: '', LIVE_PAYMENTS_ENABLED: 'false', PAYMENT_MODE: 'sandbox',
    PAYSTACK_SECRET_KEY: '', RESEND_API_KEY: '', RESEND_WEBHOOK_SECRET: '', EMAIL_FROM: '',
    ASSURAPAY_E2E_ISOLATED_AUTH: 'true',
    EMAIL_PROVIDER: 'smtp', ASSURAPAY_SMTP_HOST: '127.0.0.1', ASSURAPAY_SMTP_PORT: String(AUTH_TEST_PORTS.smtp), ASSURAPAY_SMTP_FROM: 'notifications@assurapay.test',
  };
}

function testDatabaseEnvironment() {
  const container = 'supabase_db_' + AUTH_TEST_PROJECT;
  const credentialsPath = path.join(directory, 'database-role.local.json');
  const credentials = existsSync(credentialsPath) ? JSON.parse(readFileSync(credentialsPath, 'utf8')) : { password: randomBytes(32).toString('hex') };
  if (!/^[a-f0-9]{64}$/.test(credentials.password)) throw new Error('AUTH_TEST_ROLE_CREDENTIAL_INVALID');
  for (const extension of ['crt', 'key']) command('docker', ['cp', path.join(tls, 'localhost.' + extension), container + ':/var/lib/postgresql/data/assurapay-test.' + extension]);
  command('docker', ['exec', container, 'chown', 'postgres:postgres', '/var/lib/postgresql/data/assurapay-test.crt', '/var/lib/postgresql/data/assurapay-test.key']);
  command('docker', ['exec', container, 'chmod', '600', '/var/lib/postgresql/data/assurapay-test.key']);
  command('docker', ['exec', '-i', container, 'psql', '-U', 'supabase_admin', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1'], { input: `
DO $$ BEGIN IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='assurapay_auth_ci') THEN
 CREATE ROLE assurapay_auth_ci LOGIN PASSWORD '${credentials.password}' NOSUPERUSER NOBYPASSRLS CREATEDB CREATEROLE;
END IF; END $$;
ALTER ROLE assurapay_auth_ci PASSWORD '${credentials.password}' NOSUPERUSER NOBYPASSRLS CREATEDB CREATEROLE;
SELECT 'CREATE DATABASE assurapay_auth_cert OWNER assurapay_auth_ci' WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname='assurapay_auth_cert') \\gexec
GRANT CONNECT ON DATABASE assurapay_auth_cert TO PUBLIC;
ALTER SYSTEM SET ssl_cert_file='/var/lib/postgresql/data/assurapay-test.crt';
ALTER SYSTEM SET ssl_key_file='/var/lib/postgresql/data/assurapay-test.key';
ALTER SYSTEM SET ssl=on;
SELECT pg_reload_conf();
` });
  writeFileSync(credentialsPath, JSON.stringify(credentials));
  const url = new URL(`postgres://assurapay_auth_ci@127.0.0.1:${AUTH_TEST_PORTS.database}/assurapay_auth_cert`);
  url.password = credentials.password;
  return { ASSURAPAY_TEST_DATABASE_URL: url.href, ASSURAPAY_E2E_DATABASE_SSL: 'verify-full', ASSURAPAY_DATABASE_CA_CERT: readFileSync(path.join(tls, 'localhost.crt'), 'utf8'), DATABASE_URL: '', ASSURAPAY_HOSTED_DATABASE_URL: '' };
}

function start() {
  const version = command('supabase', ['--version']).trim();
  if (version !== '2.117.0') throw new Error('AUTH_TEST_CLI_VERSION_REQUIRED: 2.117.0');
  mkdirSync(configuration, { recursive: true }); mkdirSync(tls, { recursive: true });
  if (!existsSync(path.join(tls, 'localhost.crt'))) {
    const owner = typeof process.getuid === 'function' && typeof process.getgid === 'function' ? ['--user', `${process.getuid()}:${process.getgid()}`] : [];
    command('docker', ['run', '--rm', ...owner, '--label', 'assurapay.task=isolated-auth-certification', '--mount', `type=bind,src=${tls},dst=/certs`, '--entrypoint', 'openssl', 'postgres:17',
      'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '3', '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost,IP:127.0.0.1', '-keyout', '/certs/localhost.key', '-out', '/certs/localhost.crt']);
  }
  const configPath = path.join(configuration, 'config.toml');
  const nextConfig = authTestConfiguration(tls);
  if (existsSync(configPath) && readFileSync(configPath, 'utf8') !== nextConfig) command('supabase', ['stop', '--workdir', directory]);
  writeFileSync(configPath, nextConfig);
  writeFileSync(path.join(directory, 'recovery.html'), readFileSync('docs/security/templates/recovery.html', 'utf8'));
  const log = openSync(path.join(directory, 'startup.log'), 'a');
  try { command('supabase', ['start', '--workdir', directory, '--exclude', 'realtime,storage-api,imgproxy,postgres-meta,studio,edge-runtime,logflare,vector,supavisor', '--yes'], { stdio: ['ignore', log, log] }); }
  finally { closeSync(log); }
  const status = JSON.parse(command('supabase', ['status', '--workdir', directory, '--output', 'json']));
  writeFileSync(path.join(directory, 'status.local.json'), JSON.stringify(status));
  const environment = { ...isolatedAuthEnvironment(status), ...testDatabaseEnvironment() };
  console.log(JSON.stringify({ isolatedProject: AUTH_TEST_PROJECT, authUrl: environment.ASSURAPAY_E2E_SUPABASE_URL, mailboxUrl: environment.ASSURAPAY_E2E_MAILPIT_URL, confirmationsRequired: true, tlsVerification: true }));
  return environment;
}

export function main(args = process.argv.slice(2)) {
  const action = args[0] ?? 'start';
  if (!['start', 'test', 'postgres', 'stop'].includes(action)) throw new Error('AUTH_TEST_ACTION_INVALID');
  if (action === 'stop') { command('supabase', ['stop', '--workdir', directory]); return; }
  const environment = start();
  if (action === 'test' || action === 'postgres') {
    if (!process.env.npm_execpath) throw new Error('PNPM_SCRIPT_REQUIRED');
    const result = spawnSync(process.execPath, [process.env.npm_execpath, action === 'test' ? 'certify:browser' : 'certify:postgres', ...args.slice(1)], { stdio: 'inherit', env: environment });
    process.exitCode = result.status ?? 1;
  }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
