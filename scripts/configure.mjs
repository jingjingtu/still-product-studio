import { randomBytes,createCipheriv } from 'node:crypto';
import { mkdirSync,writeFileSync,chmodSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
const rl = createInterface({input:process.stdin,output:process.stdout});
// Set terminal echo off without putting the secret in shell history.
import { execFileSync } from 'node:child_process';
let key = process.env.DIFY_API_KEY;
try {
 if(!key) { if(process.stdin.isTTY) execFileSync('stty',['-echo'],{stdio:'inherit'}); key = await rl.question('Dify API Key（输入隐藏）: '); }
} finally { if(process.stdin.isTTY) execFileSync('stty',['echo'],{stdio:'inherit'}); rl.close(); }
key=key?.trim().replace(/^<|>$/g,'');
if(!key?.startsWith('app-')) throw new Error('请输入 app- 开头的应用 API Key');
mkdirSync('.secrets',{recursive:true,mode:0o700});
const master=randomBytes(32), iv=randomBytes(12), c=createCipheriv('aes-256-gcm',master,iv);
const encrypted=Buffer.concat([c.update(key,'utf8'),c.final()]);
writeFileSync('.secrets/master.key',master.toString('base64'),{mode:0o600});
writeFileSync('.env',`DIFY_BASE_URL=https://api.dify.ai/v1\nDIFY_API_KEY_ENCRYPTED=${Buffer.concat([iv,c.getAuthTag(),encrypted]).toString('base64')}\nDIFY_MASTER_KEY_FILE=.secrets/master.key\nPORT=3000\n`,{mode:0o600});
chmodSync('.env',0o600); chmodSync('.secrets/master.key',0o600);
console.log('\n已加密保存。重启服务后生效。');
