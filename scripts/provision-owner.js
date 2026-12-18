import { openDb,run } from '../src/db.js';
import { id,now } from '../src/shared.js';
const [name,email,issuer,subject]=process.argv.slice(2);
if(!name||!email||!issuer?.startsWith('https://')||!subject)throw Error('Usage: node scripts/provision-owner.js "Name" email https://issuer subject');
const db=openDb();run(db,'INSERT INTO users(id,name,email,issuer,subject,owner,created_at) VALUES(?,?,?,?,?,1,?)',id(),name,email,issuer,subject,now());console.log('Platform owner provisioned for exact issuer and subject. Configure MFA at the identity provider.');db.close();
