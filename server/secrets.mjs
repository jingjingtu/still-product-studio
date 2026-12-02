import { readFileSync } from 'node:fs';
import { createDecipheriv } from 'node:crypto';
export function getSecrets() {
 const master = Buffer.from(readFileSync(process.env.DIFY_MASTER_KEY_FILE || '.secrets/master.key','utf8').trim(),'base64');
 const packed = Buffer.from(process.env.DIFY_API_KEY_ENCRYPTED || '', 'base64');
 const decipher = createDecipheriv('aes-256-gcm',master,packed.subarray(0,12));
 decipher.setAuthTag(packed.subarray(12,28));
 const apiKey = Buffer.concat([decipher.update(packed.subarray(28)),decipher.final()]).toString();
 return { master, apiKey };
}
