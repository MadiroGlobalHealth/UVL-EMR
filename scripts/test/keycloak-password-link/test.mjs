#!/usr/bin/env node
// Tests the « Modifier le mot de passe » link of the Mugamba user menu (#1045).
// Run by sites/mugamba/pom.xml in every build; also runnable by hand after a build:
//   node scripts/test/keycloak-password-link/test.mjs \
//     sites/mugamba/target/ozone-uvl-mugamba-1.0.0-SNAPSHOT/distro/configs/openmrs/frontend_config/uvl-mugamba-frontend-config.json \
//     sites/mugamba/target/ozone-uvl-mugamba-1.0.0-SNAPSHOT/distro/binaries/openmrs/frontend
//
// The link opens the Keycloak account page with referrer_uri set to the EMR home, so the
// page's « Revenir à openmrs » brings the user back to /openmrs/spa/home. Without
// referrer_uri, Keycloak uses the openmrs client's base URL, /openmrs, which is the legacy
// OpenMRS 2.x home page.
//
// The generic link calls navigate() of the frontend framework, which in core 11 removes
// the first literal occurrence of the EMR origin from the target
// (`.replace(window.location.origin, "")`). A referrer_uri written as
// ${OPENMRS_PUBLIC_URL}/openmrs/spa/home would therefore reach Keycloak as a relative
// path, which Keycloak 22 refuses, and the back link would disappear. The target carries
// ${OPENMRS_PUBLIC_URL} once before it (the `from` parameter, which Keycloak ignores), so
// that occurrence is the one removed.
//
// 1. The built frontend still contains that navigate() code. If a core bump changes it,
//    this fails: check the link on UAT and adjust the target.
// 2. The site's link target, with the container's envsubst values and navigate() applied,
//    goes to the Keycloak account page with referrer=openmrs and an absolute referrer_uri
//    pointing at the EMR home, and the stock password entry is removed.
//
// Node only, no dependencies, so it runs the same on macOS and in CI.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const [configPath, frontendDir] = process.argv.slice(2);
if (!configPath || !frontendDir) {
  console.error('usage: test.mjs <site frontend config> <built frontend dir>');
  process.exit(2);
}

let failures = 0;
const check = (name, ok) => {
  if (ok) {
    console.log(`  ok    ${name}`);
  } else {
    console.error(`  FAIL  ${name}`);
    failures += 1;
  }
};

const NAVIGATE_STRIP = 'replace(window.location.origin,"")';

function* jsFiles(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      yield* jsFiles(path);
    } else if (name.endsWith('.js')) {
      yield path;
    }
  }
}

let navigateFound = false;
for (const file of jsFiles(frontendDir)) {
  if (readFileSync(file, 'utf8').includes(NAVIGATE_STRIP)) {
    navigateFound = true;
    break;
  }
}
check(`the built frontend's navigate() removes the first occurrence of the origin (${NAVIGATE_STRIP})`, navigateFound);

// navigate() of core 11, reduced to what changes an absolute target.
const navigateTarget = (to, origin) => to.replace(origin, '');

const KEYCLOAK_URL = 'https://auth.example.org';
const OPENMRS_PUBLIC_URL = 'https://emr.example.org';

const config = JSON.parse(readFileSync(configPath, 'utf8'));
const slot = config['@openmrs/esm-primary-navigation-app']?.extensionSlots?.['user-panel-slot'] ?? {};
check('the stock password entry (password-changer) is removed', (slot.remove ?? []).includes('password-changer'));
check('the generic link link#keycloak-password is added', (slot.add ?? []).includes('link#keycloak-password'));

const raw = slot.configure?.['link#keycloak-password']?.target ?? '';
// envsubst in the frontend container replaces every ${VAR} it has a value for.
const substituted = raw
  .split('${KEYCLOAK_URL}').join(KEYCLOAK_URL)
  .split('${OPENMRS_PUBLIC_URL}').join(OPENMRS_PUBLIC_URL);
check('no placeholder is left after envsubst', !/\$\{/.test(substituted));

const url = new URL(navigateTarget(substituted, OPENMRS_PUBLIC_URL), OPENMRS_PUBLIC_URL);
check('the link leaves the EMR for Keycloak', url.origin === KEYCLOAK_URL);
check('it opens the account page of the ozone realm', url.pathname === '/realms/ozone/account/');
check('at « Authentification »', url.hash === '#/security/signingin');
check('with referrer=openmrs', url.searchParams.get('referrer') === 'openmrs');
check(
  'and referrer_uri = the EMR home, absolute, after navigate()',
  url.searchParams.get('referrer_uri') === `${OPENMRS_PUBLIC_URL}/openmrs/spa/home`,
);

if (failures > 0) {
  console.error(`${failures} check(s) failed`);
  process.exit(1);
}
console.log('keycloak-password-link: all checks passed');
