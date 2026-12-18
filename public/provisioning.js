// Shared contract for the server DTO and native HTML pattern (Unicode-sets/v).
export const WORKSPACE_SLUG_PATTERN=String.raw`[a-z0-9][a-z0-9\-]{1,39}`;
export const WORKSPACE_SLUG_HELP='Use 2–40 lowercase letters, numbers or hyphens, starting with a letter or number (e.g. springbok-agency).';
export const DEMO_PASSWORD_MIN=12,DEMO_PASSWORD_MAX=256;
export const DEMO_PASSWORD_HELP='Use 12–256 characters for a new demo account. No special-character or uppercase requirement.';
export function suggestWorkspaceSlug(name){
 return name.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,40).replace(/-+$/,'');
}
