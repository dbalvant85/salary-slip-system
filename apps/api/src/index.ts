import { validDate, validateEmployee } from "./validation.js";
import { encryptSensitiveValue, decryptSensitiveValue, encryptSensitiveValueWithKeyring, decryptSensitiveValueWithKeyring, hashAdministratorPin, verifyAdministratorPin, randomToken, hashSessionToken, randomOtp, hashRecoveryOtp } from "./crypto.js";
import { runReEncryptionStep, type ReEncryptionCheckpoint } from "./re-encryption-runner.js";
import { D1ReEncryptionStore } from "./d1-re-encryption-store.js";
import { previewEmployeeImport } from "./employee-import.js";
import { previewPayBankImport, type PayBankImportKind, type PayBankImportEmployee } from "./pay-bank-import.js";
import { buildMonthlySalaryPreview } from "../../../packages/payroll-core/src/monthly-preview.js";
export interface Env {
  DB: D1Database;
  ADMIN_SETUP_TOKEN: string;
  DATA_ENCRYPTION_KEY?: string;
  DATA_ENCRYPTION_KEYS?: string;
  GMAIL_OAUTH_CLIENT_ID?: string;
  GMAIL_OAUTH_CLIENT_SECRET?: string;
  GMAIL_OAUTH_REFRESH_TOKEN?: string;
  ADMIN_RECOVERY_EMAIL?: string;
  OTP_HMAC_KEY?: string;
  GOOGLE_DRIVE_CLIENT_ID?: string;
  GOOGLE_DRIVE_CLIENT_SECRET?: string;
  GOOGLE_DRIVE_REFRESH_TOKEN?: string;
}
type EmployeeStatus = "ACTIVE" | "RETIRED" | "RELEASED";
type EmployeeClass = "CLASS_3" | "CLASS_4";
type DepartmentCode = "PRIMARY" | "SECONDARY";
type EmployeeCreate = {
  id: string; sevarthId: string; departmentCode: DepartmentCode; employeeOrder: number;
  fullNameMr: string; designationCode: string; employeeClass: EmployeeClass;
  gender?: string | null; mobile?: string | null; dateOfBirth: string;
  appointmentDate: string; salaryEffectiveMonth: string; status?: EmployeeStatus;
  retirementDate?: string | null; retirementReason?: string | null;
};
type EmployeeUpdate = Omit<EmployeeCreate, "id" | "status" | "retirementDate" | "retirementReason"> & { baseVersion: number };
const corsHeaders = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "Authorization, Content-Type",
  "access-control-max-age": "86400",
  "vary": "Origin"
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...corsHeaders, "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});

function base64UrlUtf8(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function sendRecoveryOtp(env: Env, otp: string): Promise<boolean> {
  const { GMAIL_OAUTH_CLIENT_ID, GMAIL_OAUTH_CLIENT_SECRET, GMAIL_OAUTH_REFRESH_TOKEN, ADMIN_RECOVERY_EMAIL } = env;
  if (!GMAIL_OAUTH_CLIENT_ID || !GMAIL_OAUTH_CLIENT_SECRET || !GMAIL_OAUTH_REFRESH_TOKEN ||
      !ADMIN_RECOVERY_EMAIL || !env.OTP_HMAC_KEY || env.OTP_HMAC_KEY.length < 32) return false;
  try {
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: GMAIL_OAUTH_CLIENT_ID,
        client_secret: GMAIL_OAUTH_CLIENT_SECRET,
        refresh_token: GMAIL_OAUTH_REFRESH_TOKEN,
        grant_type: "refresh_token"
      })
    });
    if (!tokenResponse.ok) return false;
    const tokenData = await tokenResponse.json() as { access_token?: string };
    if (!tokenData.access_token) return false;
    const subject = "Salary Slip System - Administrator PIN Recovery";
    const body = [
      "Your Salary Slip System Administrator PIN recovery code is: " + otp,
      "",
      "This code expires in 10 minutes and can be used once.",
      "If you did not request this code, ignore this email. Do not share the code."
    ].join("\r\n");
    const mime = [
      "To: " + ADMIN_RECOVERY_EMAIL,
      "From: " + ADMIN_RECOVERY_EMAIL,
      "Subject: " + subject,
      "MIME-Version: 1.0",
      "Content-Type: text/plain; charset=UTF-8",
      "Content-Transfer-Encoding: 8bit",
      "",
      body
    ].join("\r\n");
    const sendResponse = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
      method: "POST",
      headers: { authorization: "Bearer " + tokenData.access_token, "content-type": "application/json" },
      body: JSON.stringify({ raw: base64UrlUtf8(mime) })
    });
    return sendResponse.ok;
  } catch {
    return false;
  }
}

export default {
 async fetch(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });
  if (request.method === "GET" && url.pathname === "/health") return json({ ok: true, service: "salary-slip-api" });
  if (url.pathname === "/api/backup/drive/oauth/callback" && request.method === "GET") {
    const code=url.searchParams.get("code")||"",state=url.searchParams.get("state")||"",providerError=url.searchParams.get("error");
    const headers={"content-type":"text/plain; charset=utf-8","cache-control":"no-store"};
    if(providerError)return new Response("Google Drive authorization was not completed. You may close this page.",{status:400,headers});
    if(!code||!state||!env.GOOGLE_DRIVE_CLIENT_ID||!env.GOOGLE_DRIVE_CLIENT_SECRET||!env.DATA_ENCRYPTION_KEY)
      return new Response("OAuth callback configuration is incomplete. Contact the administrator.",{status:503,headers});
    const stateHash=await hashSessionToken(state),now=new Date().toISOString();
    const saved=await env.DB.prepare("SELECT state_hash FROM google_drive_oauth_states WHERE state_hash=?1 AND used_at IS NULL AND expires_at>?2").bind(stateHash,now).first<{state_hash:string}>();
    if(!saved)return new Response("OAuth state is invalid, expired, or already used. Start the connection again.",{status:400,headers});
    const tokenResponse=await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded"},body:new URLSearchParams({code,client_id:env.GOOGLE_DRIVE_CLIENT_ID,client_secret:env.GOOGLE_DRIVE_CLIENT_SECRET,redirect_uri:url.origin+"/api/backup/drive/oauth/callback",grant_type:"authorization_code"})});
    if(!tokenResponse.ok)return new Response("Google authorization code exchange failed. Start the connection again.",{status:502,headers});
    const tokenData=await tokenResponse.json() as {refresh_token?:string;access_token?:string};
    if(!tokenData.refresh_token)return new Response("Google did not return a refresh token. Revoke the app grant in Google Account permissions and reconnect with consent.",{status:502,headers});
    const accessResponse=await fetch("https://www.googleapis.com/drive/v3/about?fields=user(displayName,emailAddress)",{headers:{authorization:"Bearer "+tokenData.access_token}});
    if(!accessResponse.ok)return new Response("Google Drive account verification failed.",{status:502,headers});
    const account=await accessResponse.json() as {user?:{displayName?:string;emailAddress?:string}};
    const encrypted=await encryptSensitiveValue(tokenData.refresh_token,env.DATA_ENCRYPTION_KEY);
    await env.DB.batch([
      env.DB.prepare("UPDATE google_drive_oauth_states SET used_at=?1 WHERE state_hash=?2 AND used_at IS NULL").bind(now,stateHash),
      env.DB.prepare("INSERT INTO google_drive_credentials (id,encrypted_refresh_token,account_email,account_name,created_at,updated_at) VALUES ('administrator',?1,?2,?3,?4,?4) ON CONFLICT(id) DO UPDATE SET encrypted_refresh_token=excluded.encrypted_refresh_token,account_email=excluded.account_email,account_name=excluded.account_name,updated_at=excluded.updated_at").bind(encrypted,account.user?.emailAddress??null,account.user?.displayName??null,now)
    ]);
    return new Response("Google Drive connected successfully to "+(account.user?.emailAddress||"your Google account")+". You may close this page and return to Salary Slip System.",{headers});
  }
  if (request.method === "GET" && url.pathname === "/api/auth/status") {
    try {
      const credential = await env.DB.prepare("SELECT 1 AS configured FROM administrator_credentials WHERE id='administrator' LIMIT 1").first<{configured:number}>();
      return json({
        ok: true,
        service: "salary-slip-api",
        databaseReachable: true,
        setupTokenConfigured: Boolean(env.ADMIN_SETUP_TOKEN),
        administratorConfigured: Boolean(credential?.configured)
      });
    } catch (error) {
      const detail = error instanceof Error ? error.message : "Unknown database error";
      return json({
        ok: false,
        service: "salary-slip-api",
        databaseReachable: false,
        setupTokenConfigured: Boolean(env.ADMIN_SETUP_TOKEN),
        administratorConfigured: false,
        error: "Administrator status check failed.",
        detail: detail.slice(0, 240)
      }, 503);
    }
  }
  if (url.pathname === "/api/auth/setup" && request.method === "POST") {
    let body:any; try { body=await request.json(); } catch { return json({error:"Invalid JSON"},400); }
    const suppliedSetupToken = typeof body?.setupToken === "string" ? body.setupToken : "";
    const configuredSetupToken = env.ADMIN_SETUP_TOKEN || "";
    if (!configuredSetupToken || suppliedSetupToken !== configuredSetupToken) {
      return json({
        error: "Setup authorization failed.",
        diagnostics: {
          workerTokenConfigured: Boolean(configuredSetupToken),
          requestTokenPresent: suppliedSetupToken.length > 0,
          exactMatch: suppliedSetupToken === configuredSetupToken && Boolean(configuredSetupToken),
          requestHasOuterWhitespace: suppliedSetupToken !== suppliedSetupToken.trim()
        }
      }, 401);
    }
    if (typeof body.pin !== "string" || !/^\d{6,12}$/.test(body.pin)) return json({error:"PIN must contain 6–12 digits."},400);
    let setupStage = "checking_existing_administrator";
    try {
      const existing=await env.DB.prepare("SELECT id FROM administrator_credentials WHERE id='administrator'").first();
      if(existing)return json({error:"Administrator setup has already been completed."},409);
      setupStage = "hashing_administrator_pin";
      const hashed=await hashAdministratorPin(body.pin),now=new Date().toISOString();
      setupStage = "writing_administrator_records";
      await env.DB.batch([
        env.DB.prepare("INSERT INTO administrator_credentials (id,pin_salt,pin_hash,hash_iterations,created_at,updated_at) VALUES ('administrator',?1,?2,?3,?4,?4)").bind(hashed.salt,hashed.hash,hashed.iterations,now),
        env.DB.prepare("INSERT INTO administrator_auth_state (id,failed_attempts,locked_until,updated_at) VALUES ('administrator',0,NULL,?1)").bind(now),
        env.DB.prepare("INSERT INTO audit_events (id,actor_id,entity_type,entity_id,action,after_json,occurred_at) VALUES (?1,'administrator','ADMIN_SECURITY','administrator','PIN_INITIALIZED',?2,?3)").bind(crypto.randomUUID(),JSON.stringify({method:"PBKDF2-SHA256"}),now)
      ]);
      const verified = await env.DB.prepare("SELECT 1 AS configured FROM administrator_credentials WHERE id='administrator' LIMIT 1").first<{configured:number}>();
      if (!verified?.configured) return json({error:"Setup write completed but verification could not find the administrator record in this D1 database."},500);
      return json({configured:true,verified:true,message:"Administrator PIN configured and verified. Sign in to continue."},201);
    } catch (error) {
      const detail = error instanceof Error ? error.message : "Unknown setup error";
      return json({
        error:"Administrator setup could not be completed.",
        stage:setupStage,
        detail:detail.slice(0,300)
      },500);
    }
  }
  if (url.pathname === "/api/auth/login" && request.method === "POST") {
    let body:any; try { body=await request.json(); } catch { return json({error:"Invalid JSON"},400); }
    if(typeof body?.pin!=="string" || !/^\d{6,12}$/.test(body.pin))return json({error:"Enter a 6–12 digit PIN."},400);
    const now=new Date().toISOString();
    const state=await env.DB.prepare("SELECT failed_attempts,locked_until FROM administrator_auth_state WHERE id='administrator'").first<{failed_attempts:number;locked_until:string|null}>();
    if(state?.locked_until && state.locked_until>now)return json({error:"Too many incorrect attempts. Try again after the 30-second lockout."},423);
    const credential=await env.DB.prepare("SELECT pin_salt,pin_hash,hash_iterations FROM administrator_credentials WHERE id='administrator'").first<{pin_salt:string;pin_hash:string;hash_iterations:number}>();
    if(!credential)return json({error:"Administrator setup is required."},503);
    const valid=await verifyAdministratorPin(body.pin,credential.pin_salt,credential.pin_hash,credential.hash_iterations);
    if(!valid){
      await env.DB.prepare(`INSERT INTO administrator_auth_state (id,failed_attempts,locked_until,updated_at)
        VALUES ('administrator',1,NULL,?1)
        ON CONFLICT(id) DO UPDATE SET failed_attempts=failed_attempts+1,
        locked_until=CASE WHEN failed_attempts+1>=5 THEN strftime('%Y-%m-%dT%H:%M:%fZ','now','+30 seconds') ELSE NULL END,
        updated_at=excluded.updated_at`).bind(now).run();
      const latest=await env.DB.prepare("SELECT failed_attempts,locked_until FROM administrator_auth_state WHERE id='administrator'").first<{failed_attempts:number;locked_until:string|null}>();
      return json({error:latest?.failed_attempts && latest.failed_attempts>=5?"Five incorrect PIN attempts. Account temporarily locked for 30 seconds.":"Incorrect Administrator PIN.",remainingAttempts:Math.max(0,5-(latest?.failed_attempts??0))},401);
    }
    await env.DB.prepare("UPDATE administrator_auth_state SET failed_attempts=0,locked_until=NULL,updated_at=?1 WHERE id='administrator'").bind(now).run();
    const token=randomToken(),tokenHash=await hashSessionToken(token),sessionId=crypto.randomUUID();
    const expiresAt=new Date(Date.now()+12*60*60*1000).toISOString();
    await env.DB.prepare("INSERT INTO administrator_sessions (id,token_hash,created_at,expires_at,last_used_at) VALUES (?1,?2,?3,?4,?3)").bind(sessionId,tokenHash,now,expiresAt).run();
    await env.DB.prepare("INSERT INTO audit_events (id,actor_id,entity_type,entity_id,action,after_json,occurred_at) VALUES (?1,'administrator','ADMIN_SECURITY',?2,'LOGIN',?3,?4)").bind(crypto.randomUUID(),sessionId,JSON.stringify({expiresAt}),now).run();
    return json({authenticated:true,token,tokenType:"Bearer",expiresAt,administratorId:"administrator"});
  }

  if (url.pathname === "/api/auth/recovery/request" && request.method === "POST") {
    const configured = env.GMAIL_OAUTH_CLIENT_ID && env.GMAIL_OAUTH_CLIENT_SECRET &&
      env.GMAIL_OAUTH_REFRESH_TOKEN && env.ADMIN_RECOVERY_EMAIL &&
      env.OTP_HMAC_KEY && env.OTP_HMAC_KEY.length >= 32;
    if (!configured) return json({error:"Recovery email service is not configured."},503);
    const nowMs = Date.now(), now = new Date(nowMs).toISOString();
    const cutoff = new Date(nowMs - 60_000).toISOString();
    await env.DB.prepare("DELETE FROM administrator_otp_challenges WHERE created_at<?1 AND (used_at IS NOT NULL OR expires_at<?1)").bind(new Date(nowMs - 86_400_000).toISOString()).run();
    const recent = await env.DB.prepare("SELECT id FROM administrator_otp_challenges WHERE created_at>?1 ORDER BY created_at DESC LIMIT 1")
      .bind(cutoff).first<{id:string}>();
    if (recent) return json({error:"Please wait before requesting another recovery code."},429);
    const credential = await env.DB.prepare("SELECT id FROM administrator_credentials WHERE id='administrator'").first();
    if (!credential) return json({error:"Administrator setup is required."},503);
    const challengeId = randomToken(), otp = randomOtp();
    const otpHmac = await hashRecoveryOtp(otp, env.OTP_HMAC_KEY!, challengeId);
    const expiresAt = new Date(nowMs + 10 * 60_000).toISOString();
    try {
      await env.DB.prepare("INSERT INTO administrator_otp_challenges (id,otp_hmac,created_at,expires_at,attempts,delivery_status) VALUES (?1,?2,?3,?4,0,'PENDING')")
        .bind(challengeId,otpHmac,now,expiresAt).run();
    } catch { return json({error:"Recovery request could not be created."},503); }
    const sent = await sendRecoveryOtp(env,otp);
    await env.DB.prepare("UPDATE administrator_otp_challenges SET delivery_status=?1,used_at=CASE WHEN ?1='FAILED' THEN ?2 ELSE used_at END WHERE id=?3 AND delivery_status='PENDING'")
      .bind(sent?"SENT":"FAILED",now,challengeId).run();
    if (!sent) return json({error:"Recovery email could not be sent. Contact the system administrator."},503);
    return json({requested:true,challengeId,expiresAt,message:"A recovery code has been sent to the registered Administrator email."});
  }

  if (url.pathname === "/api/auth/recovery/complete" && request.method === "POST") {
    let body:any; try { body=await request.json(); } catch { return json({error:"Invalid JSON"},400); }
    if (typeof body?.challengeId !== "string" || typeof body?.otp !== "string" ||
        !/^[0-9]{6}$/.test(body.otp) || typeof body?.newPin !== "string" ||
        !/^[0-9]{6,12}$/.test(body.newPin)) {
      return json({error:"A valid recovery challenge, six-digit OTP and 6–12 digit new PIN are required."},400);
    }
    if (!env.OTP_HMAC_KEY || env.OTP_HMAC_KEY.length < 32) return json({error:"Recovery service is not configured."},503);
    const challenge = await env.DB.prepare("SELECT id,otp_hmac,expires_at,attempts,used_at,delivery_status FROM administrator_otp_challenges WHERE id=?1")
      .bind(body.challengeId).first<{id:string;otp_hmac:string;expires_at:string;attempts:number;used_at:string|null;delivery_status:string}>();
    const now = new Date().toISOString();
    if (!challenge || challenge.used_at || challenge.delivery_status!=="SENT" || challenge.expires_at<=now || challenge.attempts>=5) {
      return json({error:"Recovery code is invalid, expired, or already used. Request a new code."},400);
    }
    const supplied = await hashRecoveryOtp(body.otp,env.OTP_HMAC_KEY,challenge.id);
    let diff=0;
    for(let i=0;i<Math.max(supplied.length,challenge.otp_hmac.length);i++)
      diff |= (supplied.charCodeAt(i)||0) ^ (challenge.otp_hmac.charCodeAt(i)||0);
    if(diff!==0) {
      await env.DB.prepare("UPDATE administrator_otp_challenges SET attempts=attempts+1 WHERE id=?1 AND used_at IS NULL AND attempts<5 AND expires_at>?2")
        .bind(challenge.id,now).run();
      return json({error:"Incorrect recovery code.",remainingAttempts:Math.max(0,4-challenge.attempts)},401);
    }
    const hashed=await hashAdministratorPin(body.newPin);
    const usedAt=new Date().toISOString();
    const results=await env.DB.batch([
      env.DB.prepare("UPDATE administrator_otp_challenges SET used_at=?1 WHERE id=?2 AND otp_hmac=?3 AND used_at IS NULL AND delivery_status='SENT' AND attempts<5 AND expires_at>?1")
        .bind(usedAt,challenge.id,challenge.otp_hmac),
      env.DB.prepare("UPDATE administrator_credentials SET pin_salt=?1,pin_hash=?2,hash_iterations=?3,updated_at=?4 WHERE id='administrator' AND EXISTS (SELECT 1 FROM administrator_otp_challenges WHERE id=?5 AND used_at=?4)")
        .bind(hashed.salt,hashed.hash,hashed.iterations,usedAt,challenge.id),
      env.DB.prepare("UPDATE administrator_auth_state SET failed_attempts=0,locked_until=NULL,updated_at=?1 WHERE id='administrator' AND EXISTS (SELECT 1 FROM administrator_otp_challenges WHERE id=?2 AND used_at=?1)").bind(usedAt,challenge.id),
      env.DB.prepare("UPDATE administrator_sessions SET revoked_at=?1 WHERE revoked_at IS NULL AND EXISTS (SELECT 1 FROM administrator_otp_challenges WHERE id=?2 AND used_at=?1)").bind(usedAt,challenge.id),
      env.DB.prepare("INSERT INTO audit_events (id,actor_id,entity_type,entity_id,action,after_json,occurred_at) SELECT ?1,'administrator','ADMIN_SECURITY','administrator','PIN_RESET_BY_OTP',?2,?3 WHERE EXISTS (SELECT 1 FROM administrator_otp_challenges WHERE id=?4 AND used_at=?3)")
        .bind(crypto.randomUUID(),JSON.stringify({method:"GMAIL_OTP"}),usedAt,challenge.id)
    ]);
    if(!(results[0]?.meta?.changes??0)) return json({error:"Recovery code was already used or expired. Request a new code."},409);
    return json({pinReset:true,allSessionsRevoked:true,message:"Administrator PIN reset successfully. Sign in with the new PIN."});
  }

  const authorization=request.headers.get("authorization")??"";
  const suppliedToken=authorization.startsWith("Bearer ")?authorization.slice(7):"";
  if(!suppliedToken)return json({error:"Unauthorized"},401);
  const tokenHash=await hashSessionToken(suppliedToken),now=new Date().toISOString();
  const session=await env.DB.prepare("SELECT id FROM administrator_sessions WHERE token_hash=?1 AND revoked_at IS NULL AND expires_at>?2").bind(tokenHash,now).first<{id:string}>();
  if(!session)return json({error:"Session expired or invalid. Sign in again."},401);
  await env.DB.prepare("UPDATE administrator_sessions SET last_used_at=?1 WHERE id=?2").bind(now,session.id);
  if(url.pathname==="/api/auth/change-pin" && request.method==="POST"){
    let body:any;try{body=await request.json();}catch{return json({error:"Invalid JSON"},400);}
    if(typeof body?.currentPin!=="string" || typeof body?.newPin!=="string" || !/^\d{6,12}$/.test(body.currentPin) || !/^\d{6,12}$/.test(body.newPin))
      return json({error:"Current PIN and new PIN must each contain 6–12 digits."},400);
    if(body.currentPin===body.newPin)return json({error:"New PIN must be different from the current PIN."},400);
    const credential=await env.DB.prepare("SELECT pin_salt,pin_hash,hash_iterations FROM administrator_credentials WHERE id='administrator'").first<{pin_salt:string;pin_hash:string;hash_iterations:number}>();
    if(!credential)return json({error:"Administrator PIN is not configured."},503);
    if(!await verifyAdministratorPin(body.currentPin,credential.pin_salt,credential.pin_hash,credential.hash_iterations))
      return json({error:"Current PIN is incorrect."},401);
    const hashed=await hashAdministratorPin(body.newPin),now=new Date().toISOString();
    try{
      const results=await env.DB.batch([
        env.DB.prepare("UPDATE administrator_credentials SET pin_salt=?1,pin_hash=?2,hash_iterations=?3,updated_at=?4 WHERE id='administrator' AND pin_hash=?5")
          .bind(hashed.salt,hashed.hash,hashed.iterations,now,credential.pin_hash),
        env.DB.prepare("UPDATE administrator_auth_state SET failed_attempts=0,locked_until=NULL,updated_at=?1 WHERE id='administrator'").bind(now),
        env.DB.prepare("UPDATE administrator_sessions SET revoked_at=?1 WHERE revoked_at IS NULL AND id<>?2").bind(now,session.id),
        env.DB.prepare("INSERT INTO audit_events (id,actor_id,entity_type,entity_id,action,after_json,occurred_at) VALUES (?1,'administrator','ADMIN_SECURITY','administrator','PIN_CHANGED',?2,?3)")
          .bind(crypto.randomUUID(),JSON.stringify({sessionId:session.id}),now)
      ]);
      if(!(results[0]?.meta?.changes??0))return json({error:"PIN changed by another request. Sign in again."},409);
      return json({pinChanged:true,otherSessionsRevoked:true});
    }catch{return json({error:"PIN change failed. No change was accepted."},409);}
  }
  if (url.pathname === "/api/backup/drive/oauth/start" && request.method === "POST") {
    if(!env.GOOGLE_DRIVE_CLIENT_ID||!env.GOOGLE_DRIVE_CLIENT_SECRET)return json({error:"Google OAuth Client ID and Client Secret are not configured in Cloudflare."},503);
    const state=randomToken(),stateHash=await hashSessionToken(state),now=new Date(),expiresAt=new Date(now.getTime()+600000).toISOString();
    await env.DB.prepare("DELETE FROM google_drive_oauth_states WHERE expires_at<?1 OR used_at IS NOT NULL").bind(now.toISOString()).run();
    await env.DB.prepare("INSERT INTO google_drive_oauth_states (state_hash,created_at,expires_at) VALUES (?1,?2,?3)").bind(stateHash,now.toISOString(),expiresAt).run();
    const redirectUri=url.origin+"/api/backup/drive/oauth/callback",authUrl=new URL("https://accounts.google.com/o/oauth2/v2/auth");
    authUrl.search=new URLSearchParams({client_id:env.GOOGLE_DRIVE_CLIENT_ID,redirect_uri:redirectUri,response_type:"code",scope:"https://www.googleapis.com/auth/drive.file",access_type:"offline",prompt:"select_account consent",include_granted_scopes:"true",state}).toString();
    return json({authorizationUrl:authUrl.toString(),redirectUri,expiresAt});
  }
  if (url.pathname === "/api/backup/drive/status" && request.method === "GET") {
    const stored=await env.DB.prepare("SELECT account_email,account_name FROM google_drive_credentials WHERE id='administrator'").first<{account_email:string|null;account_name:string|null}>();
    const configured=Boolean(env.GOOGLE_DRIVE_CLIENT_ID&&env.GOOGLE_DRIVE_CLIENT_SECRET&&env.DATA_ENCRYPTION_KEY);
    return json({configured,connected:Boolean(stored),provider:"Google Drive",accountEmail:stored?.account_email??null,accountName:stored?.account_name??null,message:stored?"Google Drive is connected.":"Google Drive is not connected yet."});
  }
  if (url.pathname === "/api/backup/drive/test" && request.method === "POST") {
    const { GOOGLE_DRIVE_CLIENT_ID, GOOGLE_DRIVE_CLIENT_SECRET, DATA_ENCRYPTION_KEY } = env;
    const stored=await env.DB.prepare("SELECT encrypted_refresh_token FROM google_drive_credentials WHERE id='administrator'").first<{encrypted_refresh_token:string}>();
    if(!GOOGLE_DRIVE_CLIENT_ID||!GOOGLE_DRIVE_CLIENT_SECRET||!DATA_ENCRYPTION_KEY||!stored)return json({connected:false,error:"Google Drive OAuth connection is not configured yet."},503);
    try {
      const refreshToken=await decryptSensitiveValue(stored.encrypted_refresh_token,DATA_ENCRYPTION_KEY);
      const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: GOOGLE_DRIVE_CLIENT_ID,
          client_secret: GOOGLE_DRIVE_CLIENT_SECRET,
          refresh_token: refreshToken,
          grant_type: "refresh_token"
        })
      });
      if (!tokenResponse.ok) {
        const detail = await tokenResponse.text();
        return json({ connected: false, error: "Google OAuth token refresh failed.", detail: detail.slice(0, 240) }, 502);
      }
      const tokenData = await tokenResponse.json() as { access_token?: string };
      if (!tokenData.access_token) return json({ connected: false, error: "Google did not return an access token." }, 502);
      const driveResponse = await fetch("https://www.googleapis.com/drive/v3/about?fields=user(displayName,emailAddress),storageQuota", {
        headers: { authorization: "Bearer " + tokenData.access_token }
      });
      if (!driveResponse.ok) {
        const detail = await driveResponse.text();
        return json({ connected: false, error: "Google Drive API connection failed.", detail: detail.slice(0, 240) }, 502);
      }
      const driveInfo = await driveResponse.json() as { user?: { displayName?: string; emailAddress?: string } };
      return json({ connected: true, provider: "Google Drive", accountName: driveInfo.user?.displayName ?? null,
        accountEmail: driveInfo.user?.emailAddress ?? null, message: "Google Drive connection verified." });
    } catch (error) {
      const detail = error instanceof Error ? error.message : "Unknown connection error";
      return json({ connected: false, error: "Google Drive connection test failed.", detail: detail.slice(0, 240) }, 502);
    }
  }
  if (url.pathname === "/api/backup/drive/test-upload" && request.method === "POST") {
    const { GOOGLE_DRIVE_CLIENT_ID, GOOGLE_DRIVE_CLIENT_SECRET, DATA_ENCRYPTION_KEY } = env;
    if (!GOOGLE_DRIVE_CLIENT_ID || !GOOGLE_DRIVE_CLIENT_SECRET || !DATA_ENCRYPTION_KEY)
      return json({ uploaded:false, verified:false, stage:"configuration", error:"Google Drive OAuth किंवा encryption configuration अपूर्ण आहे." },503);
    let stage = "database_lookup";
    try {
      const stored=await env.DB.prepare("SELECT encrypted_refresh_token,account_email FROM google_drive_credentials WHERE id='administrator'")
        .first<{encrypted_refresh_token:string;account_email:string|null}>();
      if(!stored)return json({uploaded:false,verified:false,stage,error:"Google Drive खाते जोडलेले नाही."},503);

      stage = "google_token_refresh";
      const refreshToken = await decryptSensitiveValue(stored.encrypted_refresh_token,DATA_ENCRYPTION_KEY);
      const tokenResponse=await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded"},
        body:new URLSearchParams({client_id:GOOGLE_DRIVE_CLIENT_ID,client_secret:GOOGLE_DRIVE_CLIENT_SECRET,
          refresh_token:refreshToken,grant_type:"refresh_token"})});
      if(!tokenResponse.ok) {
        const detail = await tokenResponse.text();
        return json({uploaded:false,verified:false,stage,error:"Google access token मिळवता आला नाही.",detail:detail.slice(0,220)},502);
      }
      const tokenData=await tokenResponse.json() as {access_token?:string};
      if(!tokenData.access_token)return json({uploaded:false,verified:false,stage,error:"Google ने access token दिला नाही."},502);

      stage = "encryption_key_decode";
      const normalizedKey = DATA_ENCRYPTION_KEY.trim().replace(/-/g,"+").replace(/_/g,"/");
      const paddedKey = normalizedKey + "=".repeat((4-normalizedKey.length%4)%4);
      const keyBytes=Uint8Array.from(atob(paddedKey),c=>c.charCodeAt(0));
      if(keyBytes.length!==32)return json({uploaded:false,verified:false,stage,error:"DATA_ENCRYPTION_KEY हा Base64 32-byte key असणे आवश्यक आहे."},503);

      stage = "aes_gcm_encrypt";
      const key=await crypto.subtle.importKey("raw",keyBytes,{name:"AES-GCM"},false,["encrypt","decrypt"]);
      const nonce=crypto.getRandomValues(new Uint8Array(12));
      const testPayload=JSON.stringify({format:"SALARY_SLIP_ENCRYPTED_TEST",version:1,purpose:"Drive upload and download verification only",
        createdAt:new Date().toISOString(),containsRealPayrollData:false,verificationText:"Salary Slip System Drive backup test"});
      const plainBytes=new TextEncoder().encode(testPayload);
      const cipherBuffer=await crypto.subtle.encrypt({name:"AES-GCM",iv:nonce},key,plainBytes);
      const cipherBytes=new Uint8Array(cipherBuffer);
      const toB64=(bytes:Uint8Array)=>{let bin="";for(const b of bytes)bin+=String.fromCharCode(b);return btoa(bin).replaceAll("+","-").replaceAll("/","_").replaceAll("=","");};
      const envelope=JSON.stringify({format:"SALARY_SLIP_ENCRYPTED_TEST",version:1,algorithm:"AES-256-GCM",nonce:toB64(nonce),ciphertext:toB64(cipherBytes)});
      const boundary="salaryslip_"+crypto.randomUUID().replace(/-/g,"");
      const metadata=JSON.stringify({name:"SalarySlip_Encrypted_Drive_Test_"+new Date().toISOString().replace(/[:.]/g,"-")+".ssbackup",
        mimeType:"application/octet-stream",description:"Encrypted connectivity test. Contains no employee or salary data."});
      const crlf=String.fromCharCode(13,10);
      const multipart="--"+boundary+crlf+"Content-Type: application/json; charset=UTF-8"+crlf+crlf+metadata+
        crlf+"--"+boundary+crlf+"Content-Type: application/octet-stream"+crlf+crlf+envelope+crlf+"--"+boundary+"--"+crlf;

      stage = "drive_upload";
      const upload=await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,size",{method:"POST",
        headers:{authorization:"Bearer "+tokenData.access_token,"content-type":"multipart/related; boundary="+boundary},body:multipart});
      if(!upload.ok){const detail=await upload.text();return json({uploaded:false,verified:false,stage,error:"Encrypted test file Drive वर upload झाले नाही.",detail:detail.slice(0,220)},502);}
      const file=await upload.json() as {id?:string;name?:string;size?:string};
      if(!file.id)return json({uploaded:false,verified:false,stage,error:"Drive ने upload file ID परत दिला नाही."},502);

      stage = "drive_download";
      const download=await fetch("https://www.googleapis.com/drive/v3/files/"+encodeURIComponent(file.id)+"?alt=media",
        {headers:{authorization:"Bearer "+tokenData.access_token}});
      if(!download.ok){const detail=await download.text();return json({uploaded:true,verified:false,stage,fileName:file.name??null,error:"Drive upload झाले; पण download verification अयशस्वी.",detail:detail.slice(0,220)},502);}
      const downloaded=await download.json() as {format?:string;version?:number;nonce?:string;ciphertext?:string};
      if(downloaded.format!=="SALARY_SLIP_ENCRYPTED_TEST"||downloaded.version!==1||!downloaded.nonce||!downloaded.ciphertext)
        return json({uploaded:true,verified:false,stage,fileName:file.name??null,error:"Downloaded test file format जुळत नाही."},502);

      stage = "aes_gcm_decrypt_verify";
      const fromB64=(value:string)=>{const normalized=value.replace(/-/g,"+").replace(/_/g,"/");const padded=normalized+"=".repeat((4-normalized.length%4)%4);const bin=atob(padded);return Uint8Array.from(bin,c=>c.charCodeAt(0));};
      const recovered=await crypto.subtle.decrypt({name:"AES-GCM",iv:fromB64(downloaded.nonce)},key,fromB64(downloaded.ciphertext));
      const verified=new TextDecoder().decode(recovered)===testPayload;
      if(!verified)return json({uploaded:true,verified:false,stage,fileName:file.name??null,error:"Downloaded file encryption verification अयशस्वी."},502);
      return json({uploaded:true,verified:true,stage:"complete",fileName:file.name??null,fileSize:file.size??null,accountEmail:stored.account_email,
        message:"Encrypted test backup Drive वर upload आणि download करून यशस्वीपणे verify झाला."},201);
    } catch(error) {
      const detail=error instanceof Error?error.message:"Unknown Drive test upload error";
      return json({uploaded:false,verified:false,stage,error:"Encrypted Drive test upload अयशस्वी.",detail:detail.slice(0,220)},502);
    }
  }
  if(url.pathname==="/api/backup/full/manifest" && request.method==="GET"){
    // D1 intentionally blocks reads from SQLite system catalog tables (SQLITE_AUTH).
    // Keep the inventory explicit and count only application tables.
    const backupTables=[
      "departments","employees","employee_pay_history","employee_bank_history","employee_pension_history",
      "rate_sets","monthly_employee_inputs","salary_bill_runs","salary_bill_lines","difference_bill_runs",
      "difference_bill_lines","audit_events","sync_mutations","employee_allowance_rules","employee_deduction_rules",
      "employee_exemptions","monthly_bill_notes","bill_approval_checklist","kirda_role_summary","bill_lock_events",
      "archived_documents","backup_history","administrator_settings","monthly_rate_snapshots","salary_bill_reconciliation"
    ];
    try{
      const tables:Array<{name:string;records:number;includedInBackup:boolean}>=[];
      for(const name of backupTables){
        const count=await env.DB.prepare('SELECT COUNT(*) AS records FROM "'+name+'"').first<{records:number}>();
        tables.push({name,records:count?.records??0,includedInBackup:true});
      }
      return json({ok:true,schemaVersion:17,tableCount:tables.length,
        recordCount:tables.reduce((n,t)=>n+t.records,0),backupTableCount:tables.length,
        backupRecordCount:tables.reduce((n,t)=>n+t.records,0),tables});
    }catch(error){
      const detail=error instanceof Error?error.message:"Unknown database inventory error";
      return json({ok:false,error:"Database inventory could not be read.",detail:detail.slice(0,200)},503);
    }
  }
  if(url.pathname==="/api/backup/full/create" && request.method==="POST"){
    const {GOOGLE_DRIVE_CLIENT_ID,GOOGLE_DRIVE_CLIENT_SECRET,DATA_ENCRYPTION_KEY}=env;
    if(!GOOGLE_DRIVE_CLIENT_ID||!GOOGLE_DRIVE_CLIENT_SECRET||!DATA_ENCRYPTION_KEY)
      return json({created:false,error:"Google Drive किंवा encryption configuration अपूर्ण आहे."},503);
    let stage="request_validation";
    try{
      let body:any={};try{body=await request.json();}catch{return json({created:false,error:"Invalid JSON"},400);}
      const kind=["DAILY","FINAL_LOCK","EMPLOYEE_MASTER_CHANGE","PRE_RESTORE"].includes(body?.backupKind)?body.backupKind:"DAILY";
      stage="drive_credential_lookup";
      const stored=await env.DB.prepare("SELECT encrypted_refresh_token,account_email FROM google_drive_credentials WHERE id='administrator'")
        .first<{encrypted_refresh_token:string;account_email:string|null}>();
      if(!stored)return json({created:false,stage,error:"Google Drive खाते जोडलेले नाही."},503);
      stage="google_token_refresh";
      const refreshToken=await decryptSensitiveValue(stored.encrypted_refresh_token,DATA_ENCRYPTION_KEY);
      const tokenResponse=await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded"},
        body:new URLSearchParams({client_id:GOOGLE_DRIVE_CLIENT_ID,client_secret:GOOGLE_DRIVE_CLIENT_SECRET,refresh_token:refreshToken,grant_type:"refresh_token"})});
      if(!tokenResponse.ok)return json({created:false,stage,error:"Google access token मिळवता आला नाही."},502);
      const tokenData=await tokenResponse.json() as {access_token?:string};
      if(!tokenData.access_token)return json({created:false,stage,error:"Google access token उपलब्ध नाही."},502);
      stage="database_snapshot";
      const tableNames=[
        "departments","employees","employee_pay_history","employee_bank_history","employee_pension_history",
        "rate_sets","monthly_employee_inputs","salary_bill_runs","salary_bill_lines","difference_bill_runs",
        "difference_bill_lines","audit_events","sync_mutations","employee_allowance_rules","employee_deduction_rules",
        "employee_exemptions","monthly_bill_notes","bill_approval_checklist","kirda_role_summary","bill_lock_events",
        "archived_documents","backup_history","administrator_settings","monthly_rate_snapshots","salary_bill_reconciliation"
      ];
      const tables:Record<string,unknown[]>={};
      for(const table of tableNames){
        const result=await env.DB.prepare("SELECT * FROM "+table).all();
        tables[table]=result.results??[];
      }
      const createdAt=new Date().toISOString(),backupId=crypto.randomUUID();
      const payload=JSON.stringify({format:"SALARY_SLIP_FULL_DATABASE_BACKUP",version:1,backupId,backupKind:kind,createdAt,
        schemaVersion:17,source:"salary-slip-api",tables});
      stage="payload_encryption";
      const normalizedKey=DATA_ENCRYPTION_KEY.trim().replace(/-/g,"+").replace(/_/g,"/");
      const keyBytes=Uint8Array.from(atob(normalizedKey+"=".repeat((4-normalizedKey.length%4)%4)),c=>c.charCodeAt(0));
      if(keyBytes.length!==32)return json({created:false,stage,error:"Encryption key 32-byte Base64 स्वरूपात नाही."},503);
      const key=await crypto.subtle.importKey("raw",keyBytes,{name:"AES-GCM"},false,["encrypt","decrypt"]);
      const nonce=crypto.getRandomValues(new Uint8Array(12)),plain=new TextEncoder().encode(payload);
      const cipher=new Uint8Array(await crypto.subtle.encrypt({name:"AES-GCM",iv:nonce},key,plain));
      const toB64=(bytes:Uint8Array)=>{let bin="";for(const b of bytes)bin+=String.fromCharCode(b);return btoa(bin).replaceAll("+","-").replaceAll("/","_").replaceAll("=","");};
      const envelope=JSON.stringify({format:"SALARY_SLIP_FULL_DATABASE_BACKUP",version:1,algorithm:"AES-256-GCM",nonce:toB64(nonce),ciphertext:toB64(cipher)});
      const digest=new Uint8Array(await crypto.subtle.digest("SHA-256",plain));
      const sha256=Array.from(digest,b=>b.toString(16).padStart(2,"0")).join("");
      stage="drive_upload";
      const fileName="SalarySlip_"+kind+"_"+createdAt.replace(/[:.]/g,"-")+".ssbackup";
      const boundary="salaryslip_"+crypto.randomUUID().replace(/-/g,""),crlf=String.fromCharCode(13,10);
      const metadata=JSON.stringify({name:fileName,mimeType:"application/octet-stream",description:"Encrypted Salary Slip System full database backup"});
      const multipart="--"+boundary+crlf+"Content-Type: application/json; charset=UTF-8"+crlf+crlf+metadata+
        crlf+"--"+boundary+crlf+"Content-Type: application/octet-stream"+crlf+crlf+envelope+crlf+"--"+boundary+"--"+crlf;
      const upload=await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,size",{method:"POST",
        headers:{authorization:"Bearer "+tokenData.access_token,"content-type":"multipart/related; boundary="+boundary},body:multipart});
      if(!upload.ok)return json({created:false,stage,error:"Encrypted database backup Drive वर upload झाला नाही.",detail:(await upload.text()).slice(0,200)},502);
      const file=await upload.json() as {id?:string;name?:string;size?:string};
      if(!file.id)return json({created:false,stage,error:"Drive file ID मिळाला नाही."},502);
      stage="drive_download_verification";
      const download=await fetch("https://www.googleapis.com/drive/v3/files/"+encodeURIComponent(file.id)+"?alt=media",{headers:{authorization:"Bearer "+tokenData.access_token}});
      if(!download.ok)return json({created:false,stage,fileName,error:"Upload झाले; download verification अयशस्वी."},502);
      const downloaded=await download.json() as {format?:string;nonce?:string;ciphertext?:string};
      if(downloaded.format!=="SALARY_SLIP_FULL_DATABASE_BACKUP"||!downloaded.nonce||!downloaded.ciphertext)
        return json({created:false,stage,fileName,error:"Downloaded backup envelope अवैध आहे."},502);
      stage="decryption_and_integrity_verification";
      const fromB64=(value:string)=>{const normalized=value.replace(/-/g,"+").replace(/_/g,"/");const bin=atob(normalized+"=".repeat((4-normalized.length%4)%4));return Uint8Array.from(bin,c=>c.charCodeAt(0));};
      const recovered=await crypto.subtle.decrypt({name:"AES-GCM",iv:fromB64(downloaded.nonce)},key,fromB64(downloaded.ciphertext));
      const recoveredBytes=new Uint8Array(recovered),recoveredDigest=new Uint8Array(await crypto.subtle.digest("SHA-256",recoveredBytes));
      const recoveredHash=Array.from(recoveredDigest,b=>b.toString(16).padStart(2,"0")).join("");
      if(recoveredHash!==sha256||new TextDecoder().decode(recoveredBytes)!==payload)throw new Error("Backup integrity verification mismatch.");
      stage="backup_history_commit";
      await env.DB.prepare("INSERT INTO backup_history (id,backup_kind,storage_provider,storage_path,sha256,encryption_algorithm,created_at,verified_at,status) VALUES (?1,?2,'GOOGLE_DRIVE',?3,?4,'AES-256-GCM',?5,?5,'VERIFIED')")
        .bind(backupId,kind,file.id,sha256,createdAt).run();
      await env.DB.prepare("INSERT INTO audit_events (id,actor_id,entity_type,entity_id,action,after_json,occurred_at) VALUES (?1,'administrator','DATABASE_BACKUP',?2,'BACKUP_CREATED',?3,?4)")
        .bind(crypto.randomUUID(),backupId,JSON.stringify({backupKind:kind,fileName,sha256,verified:true}),createdAt).run();
      return json({created:true,verified:true,backupId,backupKind:kind,fileName,fileId:file.id,sha256,accountEmail:stored.account_email,
        tableCount:tableNames.length,recordCount:Object.values(tables).reduce((n,rows)=>n+rows.length,0),message:"पूर्ण डेटाबेस Backup encrypted करून Drive वर upload आणि decrypt करून verify केला."},201);
    }catch(error){const detail=error instanceof Error?error.message:"Unknown backup error";return json({created:false,stage,error:"Full database backup अयशस्वी.",detail:detail.slice(0,240)},502);}
  }
  if(url.pathname==="/api/backup/full/history" && request.method==="GET"){
    const rows=await env.DB.prepare("SELECT id,backup_kind,storage_provider,storage_path,sha256,encryption_algorithm,created_at,verified_at,status FROM backup_history ORDER BY created_at DESC LIMIT 100").all();
    return json({items:rows.results??[]});
  }
  if(url.pathname==="/api/auth/logout" && request.method==="POST"){
    await env.DB.prepare("UPDATE administrator_sessions SET revoked_at=?1 WHERE id=?2").bind(now,session.id).run();
    await env.DB.prepare("INSERT INTO audit_events (id,actor_id,entity_type,entity_id,action,occurred_at) VALUES (?1,'administrator','ADMIN_SECURITY',?2,'LOGOUT',?3)").bind(crypto.randomUUID(),session.id,now).run();
    return json({loggedOut:true});
  }
  if (url.pathname === "/api/security/key-rotation/start" && request.method === "POST") {
    let body:any; try { body=await request.json(); } catch { return json({error:"Invalid JSON"},400); }
    if (typeof body?.reason !== "string" || body.reason.trim().length < 8) {
      return json({error:"A reason of at least 8 characters is required."},400);
    }
    if (!env.DATA_ENCRYPTION_KEYS) return json({error:"Versioned encryption keyring is not configured."},503);
    let activeKeyId:string;
    try {
      const ring=JSON.parse(env.DATA_ENCRYPTION_KEYS);
      if (!ring || typeof ring.activeKeyId!=="string" || !ring.keys || typeof ring.keys[ring.activeKeyId]!=="string")
        throw new Error("Invalid keyring");
      activeKeyId=ring.activeKeyId;
    } catch { return json({error:"Encryption keyring configuration is invalid."},503); }
    const existing=await env.DB.prepare("SELECT id FROM security_migration_jobs WHERE status='RUNNING' LIMIT 1").first<{id:string}>();
    if(existing) return json({error:"An encryption migration is already running.",jobId:existing.id},409);
    const id=crypto.randomUUID(),now=new Date().toISOString();
    try {
      await env.DB.batch([
        env.DB.prepare(`INSERT INTO security_migration_jobs
          (id,job_type,status,active_key_id,table_index,last_record_id,scanned_count,migrated_count,
           conflict_count,created_at,updated_at,started_by,reason,row_version)
          VALUES (?1,'ENCRYPTION_KEY_ROTATION','RUNNING',?2,0,NULL,0,0,0,?3,?3,'administrator',?4,1)`)
          .bind(id,activeKeyId,now,body.reason.trim()),
        env.DB.prepare(`INSERT INTO audit_events
          (id,actor_id,entity_type,entity_id,action,after_json,reason,occurred_at)
          VALUES (?1,'administrator','SECURITY_MIGRATION',?2,'KEY_ROTATION_STARTED',?3,?4,?5)`)
          .bind(crypto.randomUUID(),id,JSON.stringify({activeKeyId}),body.reason.trim(),now)
      ]);
      return json({created:true,jobId:id,status:"RUNNING",activeKeyId},201);
    } catch { return json({error:"Migration job could not be created."},409); }
  }

  const rotationMatch=url.pathname.match(/^\/api\/security\/key-rotation\/([A-Za-z0-9-]+)(?:\/(step))?$/);
  if (rotationMatch && request.method==="GET") {
    const job=await env.DB.prepare(`SELECT id,job_type,status,active_key_id,table_index,last_record_id,
      scanned_count,migrated_count,conflict_count,created_at,updated_at,completed_at,reason
      FROM security_migration_jobs WHERE id=?1`).bind(rotationMatch[1]).first();
    return job ? json({job}) : json({error:"Migration job not found."},404);
  }
  if (rotationMatch && rotationMatch[2]==="step" && request.method==="POST") {
    const id=rotationMatch[1],leaseToken=randomToken(),nowMs=Date.now();
    const leaseUntil=new Date(nowMs+120_000).toISOString();
    const claim=await env.DB.prepare(`UPDATE security_migration_jobs SET lease_token=?1,lease_expires_at=?2,
      updated_at=?3,row_version=row_version+1
      WHERE id=?4 AND status='RUNNING'
        AND (lease_token IS NULL OR lease_expires_at IS NULL OR lease_expires_at<?3)`)
      .bind(leaseToken,leaseUntil,new Date(nowMs).toISOString(),id).run();
    if(!(claim.meta.changes??0)) return json({error:"Migration job is unavailable, completed, or currently being processed."},409);
    const job=await env.DB.prepare(`SELECT table_index,last_record_id,scanned_count,migrated_count
      FROM security_migration_jobs WHERE id=?1 AND lease_token=?2`).bind(id,leaseToken)
      .first<{table_index:number;last_record_id:string|null;scanned_count:number;migrated_count:number}>();
    if(!job) return json({error:"Migration lease could not be acquired."},409);
    const checkpoint:ReEncryptionCheckpoint={tableIndex:job.table_index,lastRecordId:job.last_record_id,
      scannedCount:job.scanned_count,migratedCount:job.migrated_count};
    try {
      if(!env.DATA_ENCRYPTION_KEYS) throw new Error("Versioned encryption keyring is not configured.");
      const store=new D1ReEncryptionStore(env.DB,id,leaseToken);
      const result=await runReEncryptionStep(store,checkpoint,env.DATA_ENCRYPTION_KEYS,env.DATA_ENCRYPTION_KEY);
      const finishedAt=new Date().toISOString();
      if(result.status==="CONFLICT") {
        await env.DB.prepare(`UPDATE security_migration_jobs SET conflict_count=conflict_count+1,
          lease_token=NULL,lease_expires_at=NULL,updated_at=?1 WHERE id=?2 AND lease_token=?3`)
          .bind(finishedAt,id,leaseToken).run();
        return json({status:"CONFLICT",recordId:result.recordId,checkpoint:result.checkpoint},409);
      }
      if(result.status==="COMPLETED") {
        const results=await env.DB.batch([
          env.DB.prepare(`UPDATE security_migration_jobs SET status='COMPLETED',completed_at=?1,
            lease_token=NULL,lease_expires_at=NULL,updated_at=?1,row_version=row_version+1
            WHERE id=?2 AND status='RUNNING' AND lease_token=?3`).bind(finishedAt,id,leaseToken),
          env.DB.prepare(`INSERT INTO audit_events
            (id,actor_id,entity_type,entity_id,action,after_json,occurred_at)
            SELECT ?1,'administrator','SECURITY_MIGRATION',?2,'KEY_ROTATION_COMPLETED',?3,?4
            WHERE EXISTS (SELECT 1 FROM security_migration_jobs WHERE id=?2 AND status='COMPLETED')`)
            .bind(crypto.randomUUID(),id,JSON.stringify(result.checkpoint),finishedAt)
        ]);
        if(!(results[0]?.meta.changes??0)) return json({error:"Migration completion lost its lease."},409);
      } else {
        await env.DB.prepare("UPDATE security_migration_jobs SET lease_token=NULL,lease_expires_at=NULL,updated_at=?1 WHERE id=?2 AND lease_token=?3")
          .bind(finishedAt,id,leaseToken).run();
      }
      return json({status:result.status,checkpoint:result.checkpoint,
        ...(result.status==="PROGRESSED"?{pageScanned:result.pageScanned,pageMigrated:result.pageMigrated}:{})});
    } catch {
      const failedAt=new Date().toISOString();
      await env.DB.batch([
        env.DB.prepare(`UPDATE security_migration_jobs SET status='FAILED',lease_token=NULL,lease_expires_at=NULL,
          updated_at=?1 WHERE id=?2 AND lease_token=?3`).bind(failedAt,id,leaseToken),
        env.DB.prepare(`INSERT INTO audit_events
          (id,actor_id,entity_type,entity_id,action,reason,occurred_at)
          SELECT ?1,'administrator','SECURITY_MIGRATION',?2,'KEY_ROTATION_FAILED',
            'A migration page failed validation or storage verification; inspect securely before retrying.',?3
          WHERE EXISTS (SELECT 1 FROM security_migration_jobs WHERE id=?2 AND status='FAILED')`)
          .bind(crypto.randomUUID(),id,failedAt)
      ]);
      return json({error:"Migration step failed safely. No further pages will run; inspect the job and data before starting a new migration."},409);
    }
  }


  if(url.pathname==="/api/payroll/rates" && request.method==="GET"){
    const salaryMonth=url.searchParams.get("salaryMonth")??"";
    if(!/^\\d{4}-(0[1-9]|1[0-2])$/.test(salaryMonth))return json({error:"salaryMonth must use YYYY-MM."},400);
    const effectiveDate=salaryMonth+"-01";
    const rate=await env.DB.prepare(`SELECT id,effective_from,effective_to,da_percent_bp,hra_percent_bp,ta_amount,group_insurance_amount
      FROM rate_sets WHERE effective_from<=?1 AND (effective_to IS NULL OR effective_to>=?1)
      ORDER BY effective_from DESC LIMIT 1`).bind(effectiveDate).first();
    return json({rate:rate??null});
  }
  if(url.pathname==="/api/payroll/rates" && request.method==="POST"){
    let body:any;try{body=await request.json();}catch{return json({error:"Invalid JSON"},400);}
    if(!validDate(body?.effectiveFrom)||!Number.isSafeInteger(body?.daPercentBp)||body.daPercentBp<0||
       !Number.isSafeInteger(body?.hraPercentBp)||body.hraPercentBp<0||
       !Number.isSafeInteger(body?.taAmount)||body.taAmount<0||
       !Number.isSafeInteger(body?.groupInsuranceAmount)||body.groupInsuranceAmount<0)
      return json({error:"Valid effectiveFrom, DA/HRA basis points, TA and Group Insurance amounts are required."},400);
    const existing=await env.DB.prepare("SELECT id FROM rate_sets WHERE effective_from=?1").bind(body.effectiveFrom).first();
    if(existing)return json({error:"A rate set already exists for this effective date. Use a later date; historical rates are immutable."},409);
    const future=await env.DB.prepare("SELECT id FROM rate_sets WHERE effective_from>?1 LIMIT 1").bind(body.effectiveFrom).first();
    if(future)return json({error:"Rate sets must be added in chronological order. A later effective rate already exists."},409);
    const prior=await env.DB.prepare("SELECT id,effective_from FROM rate_sets WHERE effective_from<?1 AND effective_to IS NULL ORDER BY effective_from DESC LIMIT 1").bind(body.effectiveFrom).first<{id:string;effective_from:string}>();
    const now=new Date().toISOString(),id=crypto.randomUUID();
    try{
      const statements:D1PreparedStatement[]=[];
      if(prior)statements.push(env.DB.prepare("UPDATE rate_sets SET effective_to=?1 WHERE id=?2 AND effective_to IS NULL").bind(new Date(new Date(body.effectiveFrom+"T00:00:00Z").getTime()-86400000).toISOString().slice(0,10),prior.id));
      statements.push(env.DB.prepare(`INSERT INTO rate_sets(id,effective_from,effective_to,da_percent_bp,hra_percent_bp,ta_amount,group_insurance_amount,approved_by,approved_at)
        VALUES(?1,?2,NULL,?3,?4,?5,?6,'administrator',?7)`).bind(id,body.effectiveFrom,body.daPercentBp,body.hraPercentBp,body.taAmount,body.groupInsuranceAmount,now));
      statements.push(env.DB.prepare("INSERT INTO audit_events(id,actor_id,entity_type,entity_id,action,after_json,occurred_at) VALUES(?1,'administrator','PAYROLL_RATES',?2,'RATE_SET_CREATED',?3,?4)")
        .bind(crypto.randomUUID(),id,JSON.stringify({effectiveFrom:body.effectiveFrom,daPercentBp:body.daPercentBp,hraPercentBp:body.hraPercentBp,taAmount:body.taAmount,groupInsuranceAmount:body.groupInsuranceAmount}),now));
      await env.DB.batch(statements);return json({created:true,id},201);
    }catch{return json({error:"Rate set could not be saved. No rate changes were accepted."},409);}
  }
  if(url.pathname==="/api/payroll/preview" && request.method==="POST"){
    let body:any;try{body=await request.json();}catch{return json({error:"Invalid JSON"},400);}
    if(!["PRIMARY","SECONDARY"].includes(body?.departmentCode)||!/^\\d{4}-(0[1-9]|1[0-2])$/.test(body?.salaryMonth??""))
      return json({error:"Valid departmentCode and salaryMonth are required."},400);
    if(body.page2Note!==undefined && (typeof body.page2Note!=="string" || body.page2Note.length>2000))
      return json({error:"Page 2 note must be text up to 2000 characters."},400);
    const page2Note=(body.page2Note??"").trim();
    const monthStart=body.salaryMonth+"-01";
    const monthNumber=Number(body.salaryMonth.slice(5,7));
    const fiscalStart=(monthNumber>=4?body.salaryMonth.slice(0,4):String(Number(body.salaryMonth.slice(0,4))-1))+"-04";
    const rate=await env.DB.prepare(`SELECT id,da_percent_bp,hra_percent_bp,ta_amount,group_insurance_amount
      FROM rate_sets WHERE effective_from<=?1 AND (effective_to IS NULL OR effective_to>=?1)
      ORDER BY effective_from DESC LIMIT 1`).bind(monthStart).first<{id:string;da_percent_bp:number;hra_percent_bp:number;ta_amount:number;group_insurance_amount:number}>();
    if(!rate)return json({error:"या महिन्यासाठी लागू DA/HRA/TA दर उपलब्ध नाहीत. प्रथम Payroll Rates सेट करा."},409);
    const dept=await env.DB.prepare("SELECT id FROM departments WHERE code=?1 AND is_active=1").bind(body.departmentCode).first<{id:string}>();
    if(!dept)return json({error:"Department not found."},404);
    const roster=await env.DB.prepare(`SELECT e.id,e.employee_order,e.full_name_mr,e.designation_code,e.status,
      p.pay_commission,p.basic_pay,p.grade_pay,ph.pension_type,
      COALESCE(mi.gpf_amount,(SELECT m2.gpf_amount FROM monthly_employee_inputs m2 WHERE m2.employee_id=e.id AND m2.salary_month>=?4 AND m2.salary_month<=?2 ORDER BY m2.salary_month DESC LIMIT 1),0) AS gpf_amount,
      COALESCE(mi.ndst_amount,(SELECT m2.ndst_amount FROM monthly_employee_inputs m2 WHERE m2.employee_id=e.id AND m2.salary_month<?2 ORDER BY m2.salary_month DESC LIMIT 1),0) AS ndst_amount,
      mi.income_tax_amount,
      mi.other_deductions_amount,mi.other_allowances_amount,mi.approved_difference_amount,mi.salary_payable
      FROM employees e
      LEFT JOIN employee_pay_history p ON p.employee_id=e.id AND p.effective_from<=?1 AND (p.effective_to IS NULL OR p.effective_to>=?1)
      LEFT JOIN employee_pension_history ph ON ph.employee_id=e.id AND ph.effective_from<=?1 AND (ph.effective_to IS NULL OR ph.effective_to>=?1)
      LEFT JOIN monthly_employee_inputs mi ON mi.employee_id=e.id AND mi.salary_month=?2
      WHERE e.department_id=?3 AND e.status='ACTIVE'
      ORDER BY e.employee_order,e.id`).bind(monthStart,body.salaryMonth,dept.id,fiscalStart).all<any>();
    const employees=roster.results??[];
    if(!employees.length)return json({error:"या विभागात निवडलेल्या महिन्यासाठी सक्रिय कर्मचारी उपलब्ध नाहीत."},409);
    const missingPay=employees.filter(e=>!e.pay_commission||e.basic_pay===null||!e.pension_type);
    if(missingPay.length)return json({error:"काही सक्रिय कर्मचाऱ्यांचा लागू Pay/Pension History उपलब्ध नाही.",missingEmployees:missingPay.map(e=>({id:e.id,name:e.full_name_mr,employeeOrder:e.employee_order,missingPay:!e.pay_commission||e.basic_pay===null,missingPension:!e.pension_type}))},409);
    const exemptionRows=await env.DB.prepare(`SELECT employee_id FROM employee_exemptions WHERE exemption_code='GROUP_INSURANCE'
      AND effective_from<=?1 AND (effective_to IS NULL OR effective_to>=?1)`).bind(monthStart).all<{employee_id:string}>();
    const exempt=new Set((exemptionRows.results??[]).map(x=>x.employee_id));
    try{
      const preview=buildMonthlySalaryPreview(body.salaryMonth,body.departmentCode,employees.map(e=>({
        employeeId:e.id,employeeOrder:e.employee_order,employeeNameMr:e.full_name_mr,designationCode:e.designation_code,
        payCommission:e.pay_commission,basicPay:e.basic_pay,gradePay:e.grade_pay,pensionType:e.pension_type,
        gpfAmount:e.gpf_amount??0,ndstAmount:e.ndst_amount??0,incomeTaxAmount:e.income_tax_amount??0,
        otherDeductionsAmount:e.other_deductions_amount??0,
        groupInsuranceAmount:exempt.has(e.id)?0:rate.group_insurance_amount,
        otherAllowancesAmount:e.other_allowances_amount??0,approvedDifferenceAmount:e.approved_difference_amount??0,
        salaryPayable:e.salary_payable!==0
      })),{daPercentBp:rate.da_percent_bp,hraPercentBp:rate.hra_percent_bp,taAmount:rate.ta_amount});
      return json({preview,rateSetId:rate.id,employeeCount:employees.length,missingPayCount:0});
    }catch(error){return json({error:error instanceof Error?error.message:"Payroll preview calculation failed."},400);}
  }


  if(url.pathname==="/api/payroll/group-insurance-exemptions" && request.method==="GET"){
    const departmentCode=url.searchParams.get("departmentCode")??"";
    const salaryMonth=url.searchParams.get("salaryMonth")??"";
    if(!["PRIMARY","SECONDARY"].includes(departmentCode)||!/^\\d{4}-(0[1-9]|1[0-2])$/.test(salaryMonth))
      return json({error:"Valid departmentCode and salaryMonth are required."},400);
    const monthStart=salaryMonth+"-01";
    const result=await env.DB.prepare(`SELECT e.id AS employee_id,e.employee_order,e.full_name_mr,e.designation_code,
      x.id AS exemption_id,x.effective_from,x.effective_to,x.reason
      FROM employees e JOIN departments d ON d.id=e.department_id
      LEFT JOIN employee_exemptions x ON x.employee_id=e.id AND x.exemption_code='GROUP_INSURANCE'
        AND x.effective_from<=?1 AND (x.effective_to IS NULL OR x.effective_to>=?1)
      WHERE d.code=?2 AND e.status='ACTIVE'
      ORDER BY e.employee_order,e.id`).bind(monthStart,departmentCode).all<any>();
    return json({salaryMonth,departmentCode,employees:(result.results??[]).map(e=>({
      employeeId:e.employee_id,employeeOrder:e.employee_order,employeeNameMr:e.full_name_mr,
      designationCode:e.designation_code,exempt:!!e.exemption_id,
      exemption:e.exemption_id?{id:e.exemption_id,effectiveFrom:e.effective_from,effectiveTo:e.effective_to,reason:e.reason}:null
    }))});
  }
  if(url.pathname==="/api/payroll/group-insurance-exemptions" && request.method==="POST"){
    let body:any;try{body=await request.json();}catch{return json({error:"Invalid JSON"},400);}
    if(typeof body?.employeeId!=="string"||!body.employeeId||!validDate(body.effectiveFrom)||
       (body.effectiveTo!==undefined&&body.effectiveTo!==null&&(!validDate(body.effectiveTo)||body.effectiveTo<body.effectiveFrom))||
       typeof body.reason!=="string"||body.reason.trim().length<3||body.reason.trim().length>500)
      return json({error:"Employee, valid effective dates and a 3–500 character reason are required."},400);
    const employee=await env.DB.prepare("SELECT id FROM employees WHERE id=?1 AND status='ACTIVE'").bind(body.employeeId).first<{id:string}>();
    if(!employee)return json({error:"Active employee not found."},404);
    const effectiveTo=body.effectiveTo||null;
    const overlap=await env.DB.prepare(`SELECT id FROM employee_exemptions WHERE employee_id=?1 AND exemption_code='GROUP_INSURANCE'
      AND effective_from<=COALESCE(?2,'9999-12-31') AND COALESCE(effective_to,'9999-12-31')>=?3 LIMIT 1`)
      .bind(body.employeeId,effectiveTo,body.effectiveFrom).first();
    if(overlap)return json({error:"या कालावधीत Group Insurance सूट आधीपासून नोंदलेली आहे. विद्यमान नोंद तपासा."},409);
    const now=new Date().toISOString(),id=crypto.randomUUID();
    try{
      await env.DB.batch([
        env.DB.prepare(`INSERT INTO employee_exemptions(id,employee_id,exemption_code,effective_from,effective_to,reason,approved_by,approved_at)
          VALUES(?1,?2,'GROUP_INSURANCE',?3,?4,?5,'administrator',?6)`).bind(id,body.employeeId,body.effectiveFrom,effectiveTo,body.reason.trim(),now),
        env.DB.prepare(`INSERT INTO audit_events(id,actor_id,entity_type,entity_id,action,after_json,reason,occurred_at)
          VALUES(?1,'administrator','EMPLOYEE_EXEMPTION',?2,'GROUP_INSURANCE_EXEMPTION_CREATED',?3,?4,?5)`)
          .bind(crypto.randomUUID(),id,JSON.stringify({employeeId:body.employeeId,exemptionCode:"GROUP_INSURANCE",effectiveFrom:body.effectiveFrom,effectiveTo}),body.reason.trim(),now)
      ]);
      return json({created:true,id},201);
    }catch{return json({error:"Group Insurance exemption could not be saved."},409);}
  }

  if(url.pathname==="/api/payroll/inputs" && request.method==="POST"){
    let body:any;try{body=await request.json();}catch{return json({error:"Invalid JSON"},400);}
    const amountKeys=["gpfAmount","ndstAmount","incomeTaxAmount","otherDeductionsAmount","otherAllowancesAmount","approvedDifferenceAmount"];
    if(typeof body?.employeeId!=="string"||!body.employeeId||!/^\\d{4}-(0[1-9]|1[0-2])$/.test(body.salaryMonth??"")||
       typeof body.salaryPayable!=="boolean"||amountKeys.some(key=>!Number.isSafeInteger(body[key]??0)||(body[key]??0)<0)||
       (body.notes!==undefined&&typeof body.notes!=="string"))
      return json({error:"Employee, salary month, salary payable and valid non-negative rupee amounts are required."},400);
    const employee=await env.DB.prepare("SELECT id FROM employees WHERE id=?1 AND status='ACTIVE'").bind(body.employeeId).first<{id:string}>();
    if(!employee)return json({error:"Active employee not found."},404);
    const now=new Date().toISOString(),id=crypto.randomUUID();
    try{
      const result=await env.DB.prepare(`INSERT INTO monthly_employee_inputs
        (id,employee_id,salary_month,ndst_amount,gpf_amount,income_tax_amount,other_deductions_amount,
         other_allowances_amount,approved_difference_amount,salary_payable,notes,row_version,updated_at)
        VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,1,?12)
        ON CONFLICT(employee_id,salary_month) DO UPDATE SET
         ndst_amount=excluded.ndst_amount,gpf_amount=excluded.gpf_amount,income_tax_amount=excluded.income_tax_amount,
         other_deductions_amount=excluded.other_deductions_amount,other_allowances_amount=excluded.other_allowances_amount,
         approved_difference_amount=excluded.approved_difference_amount,salary_payable=excluded.salary_payable,
         notes=excluded.notes,row_version=monthly_employee_inputs.row_version+1,updated_at=excluded.updated_at
        RETURNING id,row_version`).bind(id,body.employeeId,body.salaryMonth,body.ndstAmount??0,body.gpfAmount??0,
          body.incomeTaxAmount??0,body.otherDeductionsAmount??0,body.otherAllowancesAmount??0,
          body.approvedDifferenceAmount??0,body.salaryPayable?1:0,body.notes??null,now).first<{id:string;row_version:number}>();
      await env.DB.prepare("INSERT INTO audit_events(id,actor_id,entity_type,entity_id,action,after_json,occurred_at) VALUES(?1,'administrator','MONTHLY_PAYROLL_INPUT',?2,'MONTHLY_INPUT_UPSERT',?3,?4)")
        .bind(crypto.randomUUID(),body.employeeId,JSON.stringify({salaryMonth:body.salaryMonth,monthlyInputId:result?.id,rowVersion:result?.row_version}),now).run();
      return json({saved:true,id:result?.id,rowVersion:result?.row_version},201);
    }catch{return json({error:"Monthly employee input could not be saved."},409);}
  }
  if(url.pathname==="/api/payroll/drafts" && request.method==="POST"){
    let body:any;try{body=await request.json();}catch{return json({error:"Invalid JSON"},400);}
    if(!["PRIMARY","SECONDARY"].includes(body?.departmentCode)||!/^\\d{4}-(0[1-9]|1[0-2])$/.test(body?.salaryMonth??""))
      return json({error:"Valid departmentCode and salaryMonth are required."},400);
    const monthStart=body.salaryMonth+"-01";
    const monthNumber=Number(body.salaryMonth.slice(5,7));
    const fiscalStart=(monthNumber>=4?body.salaryMonth.slice(0,4):String(Number(body.salaryMonth.slice(0,4))-1))+"-04";
    const rate=await env.DB.prepare(`SELECT id,da_percent_bp,hra_percent_bp,ta_amount,group_insurance_amount
      FROM rate_sets WHERE effective_from<=?1 AND (effective_to IS NULL OR effective_to>=?1)
      ORDER BY effective_from DESC LIMIT 1`).bind(monthStart).first<{id:string;da_percent_bp:number;hra_percent_bp:number;ta_amount:number;group_insurance_amount:number}>();
    if(!rate)return json({error:"Payroll rates are not configured for this month."},409);
    const dept=await env.DB.prepare("SELECT id FROM departments WHERE code=?1 AND is_active=1").bind(body.departmentCode).first<{id:string}>();
    if(!dept)return json({error:"Department not found."},404);
    const roster=await env.DB.prepare(`SELECT e.id,e.employee_order,e.full_name_mr,e.designation_code,
      (SELECT bh.account_number_encrypted FROM employee_bank_history bh WHERE bh.employee_id=e.id
        AND bh.effective_from<=?1 AND (bh.effective_to IS NULL OR bh.effective_to>=?1)
        ORDER BY bh.effective_from DESC LIMIT 1) AS bank_account_encrypted,
      ph.gpf_account_encrypted AS gpf_account_encrypted,
      p.pay_commission,p.basic_pay,p.grade_pay,ph.pension_type,
      COALESCE(mi.gpf_amount,(SELECT m2.gpf_amount FROM monthly_employee_inputs m2 WHERE m2.employee_id=e.id AND m2.salary_month>=?4 AND m2.salary_month<=?2 ORDER BY m2.salary_month DESC LIMIT 1),0) AS gpf_amount,
      COALESCE(mi.ndst_amount,(SELECT m2.ndst_amount FROM monthly_employee_inputs m2 WHERE m2.employee_id=e.id AND m2.salary_month<?2 ORDER BY m2.salary_month DESC LIMIT 1),0) AS ndst_amount,
      mi.income_tax_amount,
      mi.other_deductions_amount,mi.other_allowances_amount,mi.approved_difference_amount,mi.salary_payable
      FROM employees e
      LEFT JOIN employee_pay_history p ON p.employee_id=e.id AND p.effective_from<=?1 AND (p.effective_to IS NULL OR p.effective_to>=?1)
      LEFT JOIN employee_pension_history ph ON ph.employee_id=e.id AND ph.effective_from<=?1 AND (ph.effective_to IS NULL OR ph.effective_to>=?1)
      LEFT JOIN monthly_employee_inputs mi ON mi.employee_id=e.id AND mi.salary_month=?2
      WHERE e.department_id=?3 AND e.status='ACTIVE' ORDER BY e.employee_order,e.id`).bind(monthStart,body.salaryMonth,dept.id,fiscalStart).all<any>();
    const employees=roster.results??[];
    if(!employees.length)return json({error:"No active employees found for this department and month."},409);
    const missing=employees.filter(e=>!e.pay_commission||e.basic_pay===null||!e.pension_type);
    if(missing.length)return json({error:"Pay/Pension history missing for one or more active employees.",missingEmployees:missing.map(e=>({id:e.id,name:e.full_name_mr,employeeOrder:e.employee_order}))},409);
    const ex=await env.DB.prepare(`SELECT employee_id FROM employee_exemptions WHERE exemption_code='GROUP_INSURANCE'
      AND effective_from<=?1 AND (effective_to IS NULL OR effective_to>=?1)`).bind(monthStart).all<{employee_id:string}>();
    const exempt=new Set((ex.results??[]).map(x=>x.employee_id));
    let preview;
    try{preview=buildMonthlySalaryPreview(body.salaryMonth,body.departmentCode,employees.map(e=>({
      employeeId:e.id,employeeOrder:e.employee_order,employeeNameMr:e.full_name_mr,designationCode:e.designation_code,
      payCommission:e.pay_commission,basicPay:e.basic_pay,gradePay:e.grade_pay,pensionType:e.pension_type,
      gpfAmount:e.gpf_amount??0,ndstAmount:e.ndst_amount??0,incomeTaxAmount:e.income_tax_amount??0,
      otherDeductionsAmount:e.other_deductions_amount??0,groupInsuranceAmount:exempt.has(e.id)?0:rate.group_insurance_amount,
      otherAllowancesAmount:e.other_allowances_amount??0,approvedDifferenceAmount:e.approved_difference_amount??0,
      salaryPayable:e.salary_payable!==0
    })),{daPercentBp:rate.da_percent_bp,hraPercentBp:rate.hra_percent_bp,taAmount:rate.ta_amount});}
    catch(error){return json({error:error instanceof Error?error.message:"Payroll calculation failed."},400);}
    const roleGross=preview.roleSummaries.reduce((sum,row)=>sum+row.grossAmount,0);
    if(roleGross!==preview.totals.gross||preview.totals.gross-preview.totals.deductions!==preview.totals.net||
       preview.totals.rtgs!==preview.totals.net||preview.totals.cheque!==preview.lines.reduce((sum,line)=>sum+line.ndstAmount,0))
      return json({error:"Payroll reconciliation failed. Draft was not created."},409);
    const version=await env.DB.prepare("SELECT COALESCE(MAX(version_number),0)+1 AS next_version FROM salary_bill_runs WHERE department_id=?1 AND salary_month=?2")
      .bind(dept.id,body.salaryMonth).first<{next_version:number}>();
    const billId=crypto.randomUUID(),now=new Date().toISOString(),v=version?.next_version??1;
    const page2Note=typeof body.page2Note==="string"&&body.page2Note.trim()?body.page2Note.trim():null;
    const reconciliationChecks:Array<[string,number,number]>=[
      ["ROLE_GROSS_TO_EMPLOYEE_GROSS",preview.totals.gross,roleGross],
      ["GROSS_MINUS_DEDUCTIONS_EQUALS_NET",preview.totals.net,preview.totals.gross-preview.totals.deductions],
      ["NET_EQUALS_RTGS",preview.totals.net,preview.totals.rtgs],
      ["CHEQUE_EQUALS_NDST",preview.totals.cheque,preview.lines.reduce((sum,line)=>sum+line.ndstAmount,0)],
      ["DEPARTMENT_TOTALS",preview.totals.gross,preview.lines.reduce((sum,line)=>sum+line.grossAmount,0)]
    ];
    const statements:D1PreparedStatement[]=[
      env.DB.prepare(`INSERT INTO salary_bill_runs(id,department_id,salary_month,version_number,status,gross_total,deductions_total,net_total,page2_note_snapshot,created_at)
        VALUES(?1,?2,?3,?4,'DRAFT',?5,?6,?7,?8,?9)`).bind(billId,dept.id,body.salaryMonth,v,preview.totals.gross,preview.totals.deductions,preview.totals.net,page2Note,now),
      env.DB.prepare(`INSERT INTO monthly_rate_snapshots(id,bill_run_id,da_percent_bp,hra_percent_bp,ta_amount,group_insurance_amount,source_rate_set_id)
        VALUES(?1,?2,?3,?4,?5,?6,?7)`).bind(crypto.randomUUID(),billId,rate.da_percent_bp,rate.hra_percent_bp,rate.ta_amount,rate.group_insurance_amount,rate.id),
      ...preview.lines.map(line=>env.DB.prepare(`INSERT INTO salary_bill_lines
        (id,bill_run_id,employee_id,employee_order_snapshot,employee_name_mr_snapshot,designation_snapshot,
         basic_pay,grade_pay,da_amount,hra_amount,ta_amount,approved_difference_amount,other_allowances_amount,gross_amount,
         gpf_amount,ndst_amount,dcps_nps_amount,ptax_amount,income_tax_amount,other_deductions_amount,group_insurance_amount,
         total_deductions,net_salary,salary_payable,bank_account_encrypted_snapshot,gpf_account_encrypted_snapshot)
        VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18,?19,?20,?21,?22,?23,?24,?25,?26)`)
        .bind(crypto.randomUUID(),billId,line.employeeId,line.employeeOrder,line.employeeNameMr,line.designationCode,
          line.basicPay,line.gradePay,line.daAmount,line.hraAmount,line.taAmount,line.approvedDifferenceAmount,line.otherAllowancesAmount,
          line.grossAmount,line.gpfAmount,line.ndstAmount,line.dcpsNpsAmount,line.ptaxAmount,line.incomeTaxAmount,line.otherDeductionsAmount,
          line.groupInsuranceAmount,line.totalDeductions,line.netSalary,line.salaryPayable?1:0,
          employees.find(e=>e.id===line.employeeId)?.bank_account_encrypted??null,
          employees.find(e=>e.id===line.employeeId)?.gpf_account_encrypted??null)),
      ...preview.roleSummaries.map(row=>env.DB.prepare(`INSERT INTO kirda_role_summary(id,bill_run_id,role_group_code,role_group_label_mr,gross_total,employee_count)
        VALUES(?1,?2,?3,?4,?5,?6)`).bind(crypto.randomUUID(),billId,row.roleGroupCode,row.roleGroupLabelMr,row.grossAmount,row.employeeCount)),
      ...reconciliationChecks.map(([code,expected,actual])=>env.DB.prepare(`INSERT INTO salary_bill_reconciliation
        (id,bill_run_id,reconciliation_code,expected_amount,actual_amount,difference_amount,passed,checked_at)
        VALUES(?1,?2,?3,?4,?5,?6,1,?7)`).bind(crypto.randomUUID(),billId,code,expected,actual,actual-expected,now)),
      env.DB.prepare("INSERT INTO audit_events(id,actor_id,entity_type,entity_id,action,after_json,occurred_at) VALUES(?1,'administrator','SALARY_BILL',?2,'DRAFT_CREATED',?3,?4)")
        .bind(crypto.randomUUID(),billId,JSON.stringify({departmentCode:body.departmentCode,salaryMonth:body.salaryMonth,version:v,employeeCount:preview.lines.length}),now)
    ];
    try{await env.DB.batch(statements);return json({created:true,billRunId:billId,versionNumber:v,status:"DRAFT",employeeCount:preview.lines.length,totals:preview.totals},201);}
    catch{return json({error:"Draft bill could not be saved. No partial draft was accepted."},409);}
  }
  if(url.pathname.startsWith("/api/payroll/bills/") && url.pathname.endsWith("/review") && request.method==="GET"){
    const billId=decodeURIComponent(url.pathname.slice("/api/payroll/bills/".length,-"/review".length));
    if(!billId)return json({error:"Bill ID is required."},400);
    const bill=await env.DB.prepare(`SELECT r.id,r.salary_month,r.version_number,r.status,r.gross_total,r.deductions_total,r.net_total,
      r.page2_note_snapshot,
      d.code AS department_code,d.name_mr AS department_name
      FROM salary_bill_runs r JOIN departments d ON d.id=r.department_id WHERE r.id=?1`).bind(billId).first<any>();
    if(!bill)return json({error:"Salary bill not found."},404);
    const lines=await env.DB.prepare(`SELECT employee_order_snapshot AS employee_order,employee_name_mr_snapshot AS employee_name_mr,
      designation_snapshot AS designation,basic_pay,grade_pay,da_amount,hra_amount,ta_amount,gross_amount,gpf_amount,ndst_amount,
      dcps_nps_amount,ptax_amount,income_tax_amount,other_deductions_amount,group_insurance_amount,total_deductions,net_salary,
      salary_payable FROM salary_bill_lines WHERE bill_run_id=?1 ORDER BY employee_order_snapshot`).bind(billId).all<any>();
    const recon=await env.DB.prepare("SELECT reconciliation_code,expected_amount,actual_amount,difference_amount,passed FROM salary_bill_reconciliation WHERE bill_run_id=?1 ORDER BY reconciliation_code").bind(billId).all<any>();
    const checklist=await env.DB.prepare("SELECT item_code,item_label_mr,is_passed,checked_at,details_json FROM bill_approval_checklist WHERE bill_run_id=?1 ORDER BY item_code").bind(billId).all<any>();
    const roles=await env.DB.prepare("SELECT role_group_code,role_group_label_mr,gross_total,employee_count FROM kirda_role_summary WHERE bill_run_id=?1 ORDER BY role_group_code").bind(billId).all<any>();
    const rateSnapshot=await env.DB.prepare("SELECT da_percent_bp,hra_percent_bp,ta_amount,group_insurance_amount FROM monthly_rate_snapshots WHERE bill_run_id=?1").bind(billId).first<any>();
    return json({bill,lines:lines.results??[],roleSummaries:roles.results??[],rateSnapshot:rateSnapshot??null,reconciliation:recon.results??[],checklist:checklist.results??[]});
  }
  if(url.pathname.startsWith("/api/payroll/bills/") && url.pathname.endsWith("/pdf-data") && request.method==="GET"){
    const billId=decodeURIComponent(url.pathname.slice("/api/payroll/bills/".length,-"/pdf-data".length));
    if(!billId)return json({error:"Bill ID is required."},400);
    const bill=await env.DB.prepare(`SELECT r.id,r.salary_month,r.version_number,r.status,r.gross_total,r.deductions_total,r.net_total,
      r.page2_note_snapshot,d.code AS department_code,d.name_mr AS department_name
      FROM salary_bill_runs r JOIN departments d ON d.id=r.department_id WHERE r.id=?1`).bind(billId).first<any>();
    if(!bill)return json({error:"Salary bill not found."},404);
    const lines=await env.DB.prepare(`SELECT employee_order_snapshot AS employee_order,employee_name_mr_snapshot AS employee_name_mr,
      designation_snapshot AS designation,basic_pay,grade_pay,da_amount,hra_amount,ta_amount,approved_difference_amount,
      other_allowances_amount,gross_amount,gpf_amount,ndst_amount,dcps_nps_amount,ptax_amount,income_tax_amount,
      other_deductions_amount,group_insurance_amount,total_deductions,net_salary,salary_payable,
      bank_account_encrypted_snapshot,gpf_account_encrypted_snapshot
      FROM salary_bill_lines WHERE bill_run_id=?1 ORDER BY employee_order_snapshot`).bind(billId).all<any>();
    const rows=lines.results??[];
    if(rows.some(x=>x.bank_account_encrypted_snapshot||x.gpf_account_encrypted_snapshot) &&
      !env.DATA_ENCRYPTION_KEYS && !env.DATA_ENCRYPTION_KEY)
      return json({error:"PDF account-number decryption is not configured. No sensitive values were returned."},503);
    try{
      const decode=async(value:string|null)=>value?await decryptSensitiveValueWithKeyring(value,env.DATA_ENCRYPTION_KEYS??"",env.DATA_ENCRYPTION_KEY):null;
      const safeLines=await Promise.all(rows.map(async x=>({
        employeeOrder:x.employee_order,employeeNameMr:x.employee_name_mr,designation:x.designation,
        basicPay:x.basic_pay,gradePay:x.grade_pay,daAmount:x.da_amount,hraAmount:x.hra_amount,taAmount:x.ta_amount,
        approvedDifferenceAmount:x.approved_difference_amount,otherAllowancesAmount:x.other_allowances_amount,
        grossAmount:x.gross_amount,gpfAmount:x.gpf_amount,ndstAmount:x.ndst_amount,dcpsNpsAmount:x.dcps_nps_amount,
        ptaxAmount:x.ptax_amount,incomeTaxAmount:x.income_tax_amount,otherDeductionsAmount:x.other_deductions_amount,
        groupInsuranceAmount:x.group_insurance_amount,totalDeductions:x.total_deductions,netSalary:x.net_salary,
        rtgsAmount:x.net_salary,chequeAmount:x.ndst_amount,
        salaryPayable:x.salary_payable===1,bankAccountNumber:await decode(x.bank_account_encrypted_snapshot),
        gpfAccountNumber:await decode(x.gpf_account_encrypted_snapshot)
      })));
      const roles=await env.DB.prepare("SELECT role_group_code,role_group_label_mr,gross_total,employee_count FROM kirda_role_summary WHERE bill_run_id=?1 ORDER BY role_group_code").bind(billId).all<any>();
      const rate=await env.DB.prepare("SELECT da_percent_bp,hra_percent_bp,ta_amount,group_insurance_amount FROM monthly_rate_snapshots WHERE bill_run_id=?1").bind(billId).first<any>();
      return json({bill,lines:safeLines,roleSummaries:roles.results??[],rateSnapshot:rate??null});
    }catch{return json({error:"PDF source data could not be decrypted safely. No PDF data was returned."},503);}
  }
  if(url.pathname.startsWith("/api/payroll/bills/") && url.pathname.endsWith("/checklist") && request.method==="POST"){
    const billId=decodeURIComponent(url.pathname.slice("/api/payroll/bills/".length,-"/checklist".length));
    let body:any;try{body=await request.json();}catch{return json({error:"Invalid JSON"},400);}
    const allowed=["EMPLOYEE_COUNT_AND_ORDER","ROLE_GROSS_RECONCILIATION","DEDUCTIONS_AND_NET","RTGS_AND_CHEQUE","NO_PAY_EMPLOYEES","AMOUNTS_VALID","PDF_PAGE_1_REVIEWED","PDF_PAGE_2_REVIEWED"];
    if(!billId||typeof body?.itemCode!=="string"||!allowed.includes(body.itemCode)||body.confirmed!==true)
      return json({error:"A valid checklist item and explicit confirmation are required."},400);
    const bill=await env.DB.prepare("SELECT id,status FROM salary_bill_runs WHERE id=?1").bind(billId).first<{id:string;status:string}>();
    if(!bill)return json({error:"Salary bill not found."},404);
    if(bill.status!=="DRAFT"&&bill.status!=="IN_REVIEW")return json({error:"Only a draft or in-review bill can be checked."},409);
    const lines=await env.DB.prepare("SELECT employee_order_snapshot,employee_name_mr_snapshot,gross_amount,total_deductions,net_salary,net_salary AS rtgs_amount,ndst_amount AS cheque_amount,ndst_amount,salary_payable FROM salary_bill_lines WHERE bill_run_id=?1 ORDER BY employee_order_snapshot").bind(billId).all<any>();
    const rows=lines.results??[];
    const recon=await env.DB.prepare("SELECT reconciliation_code,passed FROM salary_bill_reconciliation WHERE bill_run_id=?1").bind(billId).all<any>();
    const passedCodes=new Set((recon.results??[]).filter(x=>x.passed===1).map(x=>x.reconciliation_code));
    const checks:Record<string,boolean>={
      EMPLOYEE_COUNT_AND_ORDER:rows.length>0&&rows.every((x,i)=>i===0||rows[i-1].employee_order_snapshot<=x.employee_order_snapshot),
      ROLE_GROSS_RECONCILIATION:passedCodes.has("ROLE_GROSS_TO_EMPLOYEE_GROSS")&&passedCodes.has("DEPARTMENT_TOTALS"),
      DEDUCTIONS_AND_NET:passedCodes.has("GROSS_MINUS_DEDUCTIONS_EQUALS_NET"),
      RTGS_AND_CHEQUE:passedCodes.has("NET_EQUALS_RTGS")&&passedCodes.has("CHEQUE_EQUALS_NDST")&&rows.every(x=>x.rtgs_amount===x.net_salary&&x.cheque_amount===x.ndst_amount),
      NO_PAY_EMPLOYEES:rows.every(x=>x.salary_payable!==0||(x.gross_amount===0&&x.total_deductions===0&&x.net_salary===0)),
      AMOUNTS_VALID:rows.every(x=>[x.gross_amount,x.total_deductions,x.net_salary].every(Number.isSafeInteger)&&x.gross_amount>=0&&x.total_deductions>=0&&x.net_salary>=0),
      PDF_PAGE_1_REVIEWED:false,PDF_PAGE_2_REVIEWED:false
    };
    if(!checks[body.itemCode])return json({error:"ही तपासणी server-side validation मध्ये पास झालेली नाही. संबंधित गणना किंवा PDF आधी दुरुस्त करा."},409);
    const labels:Record<string,string>={EMPLOYEE_COUNT_AND_ORDER:"कर्मचारी संख्या आणि क्रम",ROLE_GROSS_RECONCILIATION:"पदनिहाय Gross ताळमेळ",DEDUCTIONS_AND_NET:"कपात आणि Net Salary",RTGS_AND_CHEQUE:"RTGS आणि CHEQUE",NO_PAY_EMPLOYEES:"वेतन देय नसलेले कर्मचारी",AMOUNTS_VALID:"रक्कम व गणना वैधता",PDF_PAGE_1_REVIEWED:"PDF पान १ तपासले",PDF_PAGE_2_REVIEWED:"PDF पान २ तपासले"};
    const now=new Date().toISOString();
    await env.DB.prepare(`INSERT INTO bill_approval_checklist(id,bill_run_id,item_code,item_label_mr,is_passed,checked_by,checked_at,details_json)
      VALUES(?1,?2,?3,?4,1,'administrator',?5,?6)
      ON CONFLICT(bill_run_id,item_code) DO UPDATE SET is_passed=1,checked_by='administrator',checked_at=excluded.checked_at,details_json=excluded.details_json`)
      .bind(crypto.randomUUID(),billId,body.itemCode,labels[body.itemCode],now,JSON.stringify({serverValidated:true})).run();
    await env.DB.prepare("UPDATE salary_bill_runs SET status='IN_REVIEW' WHERE id=?1 AND status='DRAFT'").bind(billId).run();
    return json({checked:true,itemCode:body.itemCode,serverValidated:true});
  }
  if(url.pathname.startsWith("/api/payroll/bills/") && url.pathname.endsWith("/final-lock") && request.method==="POST"){
    const billId=decodeURIComponent(url.pathname.slice("/api/payroll/bills/".length,-"/final-lock".length));
    let body:any;try{body=await request.json();}catch{return json({error:"Invalid JSON"},400);}
    if(body?.confirm!==true||typeof body?.authorizationPin!=="string"||!/^\\d{6,12}$/.test(body.authorizationPin))
      return json({error:"Explicit confirmation and Administrator PIN are required."},400);
    const bill=await env.DB.prepare("SELECT id,status,pdf_page1_hash,pdf_page2_hash FROM salary_bill_runs WHERE id=?1").bind(billId).first<any>();
    if(!bill)return json({error:"Salary bill not found."},404);
    if(bill.status!=="IN_REVIEW")return json({error:"Bill must be in review before Final Lock."},409);
    if(!bill.pdf_page1_hash||!bill.pdf_page2_hash)return json({error:"Final Lock blocked: the professional two-page salary bill PDF has not yet been generated and integrity-verified. No lock was applied."},409);
    const items=await env.DB.prepare("SELECT item_code,is_passed FROM bill_approval_checklist WHERE bill_run_id=?1").bind(billId).all<any>();
    const required=["EMPLOYEE_COUNT_AND_ORDER","ROLE_GROSS_RECONCILIATION","DEDUCTIONS_AND_NET","RTGS_AND_CHEQUE","NO_PAY_EMPLOYEES","AMOUNTS_VALID","PDF_PAGE_1_REVIEWED","PDF_PAGE_2_REVIEWED"];
    const completed=new Set((items.results??[]).filter(x=>x.is_passed===1).map(x=>x.item_code));
    const missing=required.filter(x=>!completed.has(x));
    if(missing.length)return json({error:"Approval Checklist अपूर्ण आहे. Final Lock रोखले.",missingItems:missing},409);
    const credential=await env.DB.prepare("SELECT pin_salt,pin_hash,hash_iterations FROM administrator_credentials WHERE id='administrator'").first<{pin_salt:string;pin_hash:string;hash_iterations:number}>();
    if(!credential||!await verifyAdministratorPin(body.authorizationPin,credential.pin_salt,credential.pin_hash,credential.hash_iterations))
      return json({error:"Administrator authorization failed."},401);
    const now=new Date().toISOString();
    const result=await env.DB.prepare("UPDATE salary_bill_runs SET status='FINAL_LOCKED',locked_by='administrator',locked_at=?1 WHERE id=?2 AND status='IN_REVIEW'").bind(now,billId).run();
    if(!result.meta.changes)return json({error:"Bill status changed concurrently. Refresh and review again."},409);
    await env.DB.batch([
      env.DB.prepare("INSERT INTO bill_lock_events(id,bill_run_id,event_type,reason,actor_id,occurred_at) VALUES(?1,?2,'LOCK','Administrator Final Lock','administrator',?3)").bind(crypto.randomUUID(),billId,now),
      env.DB.prepare("INSERT INTO audit_events(id,actor_id,entity_type,entity_id,action,after_json,occurred_at) VALUES(?1,'administrator','SALARY_BILL',?2,'FINAL_LOCK',?3,?4)").bind(crypto.randomUUID(),billId,JSON.stringify({lockedAt:now}),now)
    ]);
    return json({locked:true,billRunId:billId,status:"FINAL_LOCKED",lockedAt:now});
  }

  // Flexible Employee Staging API. Payroll employees remain in the existing employees table.
  if (url.pathname === "/api/employees/staging" && request.method === "GET") {
    const result = await env.DB.prepare(`
      SELECT employee_id,sevarth_id,department_id,employee_order,full_name_mr,designation_code,
        employee_class,gender,mobile,date_of_birth,appointment_date,retirement_date,
        profile_status,source,row_version,created_at,updated_at
      FROM employee_profile_staging ORDER BY department_id,employee_order,full_name_mr
    `).all();
    return json({ employees: result.results ?? [] });
  }
  if (url.pathname === "/api/employees/staging/preview" && request.method === "POST") {
    let body:any; try { body=await request.json(); } catch { return json({error:"Invalid JSON"},400); }
    if (!Array.isArray(body?.employees) || body.employees.length < 1 || body.employees.length > 500)
      return json({error:"employees must contain 1–500 rows."},400);
    const existing = await env.DB.prepare("SELECT employee_id,sevarth_id FROM employee_profile_staging").all<any>();
    const existingIds = new Set((existing.results??[]).map((x:any)=>String(x.employee_id)));
    const existingSevarth = new Set((existing.results??[]).filter((x:any)=>x.sevarth_id).map((x:any)=>String(x.sevarth_id).trim().toUpperCase()));
    const seenIds=new Set<string>(),seenSevarth=new Set<string>();
    const rows=body.employees.map((raw:any,index:number)=>{
      const employee=raw&&typeof raw==="object"&&!Array.isArray(raw)?raw:{};
      const errors:string[]=[];
      const id=typeof employee.employeeId==="string"?employee.employeeId.trim():"";
      const sevarth=typeof employee.sevarthId==="string"?employee.sevarthId.trim().toUpperCase():"";
      if(!id)errors.push("Local Employee ID is required.");
      if(id&&seenIds.has(id))errors.push("Duplicate Local Employee ID in this import.");
      if(id)seenIds.add(id);
      if(id&&existingIds.has(id))errors.push("Local Employee ID already exists in staging.");
      if(sevarth&&!/^[A-Z0-9-]{3,40}$/.test(sevarth))errors.push("Sevarth ID format is invalid.");
      if(sevarth&&seenSevarth.has(sevarth))errors.push("Duplicate Sevarth ID in this import.");
      if(sevarth)seenSevarth.add(sevarth);
      if(sevarth&&existingSevarth.has(sevarth))errors.push("Sevarth ID already exists in staging.");
      if(employee.departmentCode!=null&&!["PRIMARY","SECONDARY"].includes(employee.departmentCode))errors.push("Department must be PRIMARY or SECONDARY when supplied.");
      if(employee.mobile!=null&&employee.mobile!==""&&!/^\d{10}$/.test(String(employee.mobile)))errors.push("Mobile number must contain 10 digits.");
      return {rowNumber:index+1,employee,errors};
    });
    const validRows=rows.filter((x:any)=>x.errors.length===0).length;
    return json({preview:{valid:validRows===rows.length,totalRows:rows.length,validRows,invalidRows:rows.length-validRows,rows},
      canCommit:validRows===rows.length,message:"Preview only. No employee records were written."});
  }
  if (url.pathname === "/api/employees/staging/commit" && request.method === "POST") {
    let body:any; try { body=await request.json(); } catch { return json({error:"Invalid JSON"},400); }
    if(body?.confirm!==true||!Array.isArray(body.employees)||body.employees.length<1||body.employees.length>500)
      return json({error:"Explicit confirmation and 1–500 employee rows are required."},400);
    const existing=await env.DB.prepare("SELECT employee_id,sevarth_id FROM employee_profile_staging").all<any>();
    const existingIds=new Set((existing.results??[]).map((x:any)=>String(x.employee_id)));
    const existingSevarth=new Set((existing.results??[]).filter((x:any)=>x.sevarth_id).map((x:any)=>String(x.sevarth_id).trim().toUpperCase()));
    const ids=new Set<string>(),sevarths=new Set<string>(),errors:Array<{rowNumber:number;errors:string[]}>=[],rows:any[]=[];
    for(let i=0;i<body.employees.length;i++){
      const x=body.employees[i]??{},id=typeof x.employeeId==="string"?x.employeeId.trim():"",sevarth=typeof x.sevarthId==="string"?x.sevarthId.trim().toUpperCase():"",e:string[]=[];
      if(!id)e.push("Local Employee ID is required.");
      if(id&&(ids.has(id)||existingIds.has(id)))e.push("Local Employee ID is duplicate or already exists.");
      if(id)ids.add(id);
      if(sevarth&&!/^[A-Z0-9-]{3,40}$/.test(sevarth))e.push("Sevarth ID format is invalid.");
      if(sevarth&&(sevarths.has(sevarth)||existingSevarth.has(sevarth)))e.push("Sevarth ID is duplicate or already exists.");
      if(sevarth)sevarths.add(sevarth);
      if(x.departmentCode!=null&&!["PRIMARY","SECONDARY"].includes(x.departmentCode))e.push("Department must be PRIMARY or SECONDARY when supplied.");
      if(x.mobile!=null&&x.mobile!==""&&!/^\d{10}$/.test(String(x.mobile)))e.push("Mobile number must contain 10 digits.");
      if(e.length)errors.push({rowNumber:i+1,errors:e}); else rows.push(x);
    }
    if(errors.length)return json({error:"Import validation failed. No records were written.",errors},409);
    const now=new Date().toISOString(),statements:D1PreparedStatement[]=[];
    for(const x of rows){
      const dep=x.departmentCode?await env.DB.prepare("SELECT id FROM departments WHERE code=?1 AND is_active=1").bind(x.departmentCode).first<{id:string}>():null;
      if(x.departmentCode&&!dep)return json({error:"Department is not configured: "+x.departmentCode},409);
      statements.push(env.DB.prepare(`INSERT INTO employee_profile_staging
        (employee_id,sevarth_id,department_id,employee_order,full_name_mr,designation_code,employee_class,gender,mobile,
         date_of_birth,appointment_date,retirement_date,profile_status,source,row_version,created_at,updated_at)
        VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,'PENDING','HTML_LOCAL_MASTER',1,?13,?13)`)
        .bind(String(x.employeeId).trim(),x.sevarthId?String(x.sevarthId).trim().toUpperCase():null,dep?.id??null,
          Number.isSafeInteger(x.employeeOrder)&&x.employeeOrder>0?x.employeeOrder:null,
          x.fullNameMr||null,x.designationCode||null,x.employeeClass||null,x.gender||null,x.mobile||null,
          x.dateOfBirth||null,x.appointmentDate||null,x.retirementDate||null,now));
      statements.push(env.DB.prepare("INSERT INTO audit_events(id,actor_id,entity_type,entity_id,action,after_json,occurred_at) VALUES(?1,'administrator','EMPLOYEE_PROFILE',?2,'STAGING_IMPORT',?3,?4)")
        .bind(crypto.randomUUID(),String(x.employeeId).trim(),JSON.stringify({source:"HTML_LOCAL_MASTER",sevarthIdPresent:Boolean(x.sevarthId)}),now));
    }
    try{
      const result=await env.DB.batch(statements);
      return json({imported:true,totalRows:rows.length,auditEvents:rows.length,message:"Partial employee profiles imported safely. Payroll employee records were not modified."},201);
    }catch(error){
      const detail=error instanceof Error?error.message:"Database write failed.";
      return json({imported:false,error:"Staging import failed; no partial import was accepted.",detail:detail.slice(0,180)},409);
    }
  }
  if (url.pathname.startsWith("/api/employees/staging/") && request.method === "PATCH") {
    const employeeId=decodeURIComponent(url.pathname.slice("/api/employees/staging/".length));
    if(!employeeId||employeeId.includes("/"))return json({error:"Invalid Local Employee ID."},400);
    let body:any;try{body=await request.json();}catch{return json({error:"Invalid JSON"},400);}
    if(!Number.isSafeInteger(body?.baseVersion)||body.baseVersion<1)return json({error:"baseVersion is required."},400);
    const current=await env.DB.prepare("SELECT row_version FROM employee_profile_staging WHERE employee_id=?1").bind(employeeId).first<{row_version:number}>();
    if(!current)return json({error:"Staging employee not found."},404);
    if(current.row_version!==body.baseVersion)return json({error:"Version conflict. Reload employee profile.",currentVersion:current.row_version},409);
    const allowed=["sevarthId","fullNameMr","departmentCode","employeeOrder","designationCode","employeeClass","gender","mobile","dateOfBirth","appointmentDate","retirementDate"];
    if(!allowed.some(k=>Object.prototype.hasOwnProperty.call(body,k)))return json({error:"No editable profile fields supplied."},400);
    const fields:any={sevarth_id:"sevarthId",full_name_mr:"fullNameMr",employee_order:"employeeOrder",designation_code:"designationCode",employee_class:"employeeClass",gender:"gender",mobile:"mobile",date_of_birth:"dateOfBirth",appointment_date:"appointmentDate",retirement_date:"retirementDate"};
    const sets:string[]=[],values:any[]=[];
    for(const [column,key] of Object.entries(fields) as Array<[string,string]>)if(Object.prototype.hasOwnProperty.call(body,key)){sets.push(column+"=?");values.push(body[key]||null);}
    if(Object.prototype.hasOwnProperty.call(body,"departmentCode")){
      const dep=body.departmentCode?await env.DB.prepare("SELECT id FROM departments WHERE code=?1 AND is_active=1").bind(body.departmentCode).first<{id:string}>():null;
      if(body.departmentCode&&!dep)return json({error:"Department is not configured."},400);
      sets.push("department_id=?");values.push(dep?.id??null);
    }
    const now=new Date().toISOString();sets.push("row_version=row_version+1","updated_at=?");values.push(now,employeeId,body.baseVersion);
    try{
      const result=await env.DB.prepare("UPDATE employee_profile_staging SET "+sets.join(",")+" WHERE employee_id=? AND row_version=?").bind(...values).run();
      if(!result.meta.changes)return json({error:"Profile changed concurrently. Reload and retry."},409);
      await env.DB.prepare("INSERT INTO audit_events(id,actor_id,entity_type,entity_id,action,after_json,occurred_at) VALUES(?1,'administrator','EMPLOYEE_PROFILE',?2,'STAGING_PROFILE_UPDATE',?3,?4)")
        .bind(crypto.randomUUID(),employeeId,JSON.stringify({updatedFields:Object.keys(body).filter(k=>allowed.includes(k))}),now).run();
      return json({updated:true,employeeId,rowVersion:body.baseVersion+1});
    }catch(error){return json({error:"Profile update failed.",detail:(error instanceof Error?error.message:"Unknown error").slice(0,160)},409);}
  }

  if (url.pathname === "/api/departments" && request.method === "GET") {
    const result = await env.DB.prepare("SELECT code,name_mr,is_active,row_version FROM departments ORDER BY CASE code WHEN 'PRIMARY' THEN 1 ELSE 2 END").all();
    return json({ departments: result.results ?? [] });
  }
  if (url.pathname === "/api/designations" && request.method === "GET") {
    return json({ designations: [
      { code: "HEADMASTER", labelMr: "मुख्याध्यापक", configurable: false },
      { code: "TEACHER_MALE", labelMr: "उपशिक्षक", configurable: false },
      { code: "TEACHER_FEMALE", labelMr: "उपशिक्षिका", configurable: false },
      { code: "CLERK", labelMr: "लिपिक", configurable: false },
      { code: "LAB_ASSISTANT", labelMr: "प्रयोगशाळा सहाय्यक", configurable: false },
      { code: "PEON", labelMr: "शिपाई", configurable: false },
      { code: "ATTENDANT", labelMr: "परिचर", configurable: false },
      { code: "COOK", labelMr: "स्वयंपाकी", configurable: false },
      { code: "KAMATHI", labelMr: "कामाठी", configurable: false },
      { code: "HELPER", labelMr: "मदतनीस", configurable: false },
      { code: "OTHER", labelMr: "इतर पदनाम", configurable: true }
    ] });
  }
  if (url.pathname === "/api/employees/import/preview" && request.method === "POST") {
    let body: any;
    try { body = await request.json(); } catch { return json({error:"Invalid JSON"},400); }
    if (!body || !Array.isArray(body.employees)) return json({error:"employees must be an array."},400);
    let preview;
    try {
      const existing = await env.DB.prepare("SELECT sevarth_id FROM employees").all<{sevarth_id:string}>();
      const ids = new Set((existing.results ?? []).map(row => row.sevarth_id.trim().toUpperCase()));
      preview = previewEmployeeImport(body.employees, ids);
    } catch (error) {
      return json({error: error instanceof Error ? error.message : "Import preview failed."},400);
    }
    return json({ preview, canCommit: false, message: "Preview only. No employee records were written." });
  }
  if (url.pathname === "/api/employees/import/commit" && request.method === "POST") {
    let body:any;
    try { body = await request.json(); } catch { return json({error:"Invalid JSON"},400); }
    if (!body || body.confirm !== true || !Array.isArray(body.employees) ||
        !body.departmentVersions || typeof body.departmentVersions !== "object" ||
        Array.isArray(body.departmentVersions)) {
      return json({error:"Explicit confirmation, employee rows and departmentVersions are required."},400);
    }
    let preview;
    try {
      const existing = await env.DB.prepare("SELECT sevarth_id FROM employees").all<{sevarth_id:string}>();
      preview = previewEmployeeImport(body.employees,(new Set((existing.results ?? []).map(row=>row.sevarth_id.trim().toUpperCase()))));
    } catch (error) {
      return json({error:error instanceof Error?error.message:"Import validation failed."},400);
    }
    if (!preview.valid) return json({error:"Import validation failed. Correct every row and preview again.",preview},409);
    const grouped = new Map<DepartmentCode,EmployeeCreate[]>();
    for (const row of body.employees as EmployeeCreate[]) {
      const list=grouped.get(row.departmentCode) ?? [];
      list.push(row); grouped.set(row.departmentCode,list);
    }
    const statements:D1PreparedStatement[]=[];
    const now=new Date().toISOString();
    const expectedVersions:Record<string,number>={};
    for (const [code,rows] of grouped) {
      const department=await env.DB.prepare("SELECT id,row_version FROM departments WHERE code=?1 AND is_active=1").bind(code)
        .first<{id:string;row_version:number}>();
      if (!department) return json({error:"Department is not configured: "+code},409);
      const suppliedVersion=body.departmentVersions[code];
      if (!Number.isSafeInteger(suppliedVersion) || suppliedVersion!==department.row_version)
        return json({error:"Department roster version conflict. Reload the roster and preview again.",department:code,currentVersion:department.row_version},409);
      const roster=await env.DB.prepare("SELECT employee_order FROM employees WHERE department_id=?1 ORDER BY employee_order").bind(department.id)
        .all<{employee_order:number}>();
      const existingOrders=(roster.results??[]).map(item=>item.employee_order);
      if (existingOrders.some((order,index)=>order!==index+1))
        return json({error:"Department roster is not contiguous. Repair ordering before import.",department:code},409);
      const start=existingOrders.length+1;
      rows.sort((a,b)=>a.employeeOrder-b.employeeOrder);
      if (rows.some((row,index)=>row.employeeOrder!==start+index))
        return json({error:"Bulk import currently appends rows only. Employee order must continue from "+start+" in "+code+".",department:code},400);
      const nextVersion=department.row_version+1;
      expectedVersions[code]=nextVersion;
      statements.push(env.DB.prepare("UPDATE departments SET row_version=row_version+1 WHERE id=?1 AND row_version=?2 AND is_active=1")
        .bind(department.id,department.row_version));
      for (const row of rows) {
        statements.push(env.DB.prepare(`INSERT INTO employees
          (id,sevarth_id,department_id,employee_order,full_name_mr,designation_code,employee_class,gender,mobile,
           date_of_birth,appointment_date,salary_effective_month,status,retirement_date,retirement_reason,row_version,created_at,updated_at)
          SELECT ?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,1,?16,?16
          WHERE EXISTS (SELECT 1 FROM departments WHERE id=?3 AND row_version=?17)`)
          .bind(row.id,row.sevarthId.trim(),department.id,row.employeeOrder,row.fullNameMr.trim(),row.designationCode,row.employeeClass,
            row.gender??null,row.mobile??null,row.dateOfBirth,row.appointmentDate,row.salaryEffectiveMonth,row.status??"ACTIVE",
            row.retirementDate??null,row.retirementReason??null,now,nextVersion));
        statements.push(env.DB.prepare(`INSERT INTO employee_department_history
          (id,employee_id,from_department_id,to_department_id,effective_date,transfer_reason,approved_by,approved_at)
          SELECT ?1,?2,?3,?3,?4,'Initial department assignment','administrator',?5
          WHERE EXISTS (SELECT 1 FROM employees WHERE id=?2)`)
          .bind(crypto.randomUUID(),row.id,department.id,row.appointmentDate,now));
        statements.push(env.DB.prepare(`INSERT INTO audit_events
          (id,actor_id,entity_type,entity_id,action,after_json,occurred_at)
          SELECT ?1,'administrator','EMPLOYEE',?2,'BULK_IMPORT_CREATE',?3,?4
          WHERE EXISTS (SELECT 1 FROM employees WHERE id=?2)`)
          .bind(crypto.randomUUID(),row.id,JSON.stringify({departmentCode:code,employeeOrder:row.employeeOrder,source:"validated_bulk_import"}),now));
      }
    }
    try {
      const results=await env.DB.batch(statements);
      let cursor=0;
      for (const [code,rows] of grouped) {
        if (!(results[cursor++]?.meta?.changes??0)) return json({error:"Department roster changed during import. No rows were accepted.",department:code},409);
        for (let i=0;i<rows.length;i++) {
          if (!(results[cursor++]?.meta?.changes??0)) return json({error:"Bulk import row could not be inserted. Transaction was rejected.",department:code},409);
          cursor+=2;
        }
      }
      return json({imported:true,totalRows:body.employees.length,departmentVersions:expectedVersions,
        message:"Employee records imported and audit/history entries created atomically."},201);
    } catch (error) {
      const message=String(error);
      if (/UNIQUE constraint failed: employees.sevarth_id/i.test(message)) return json({error:"A Sevarth ID already exists. Reload and preview the import again."},409);
      if (/UNIQUE constraint failed: employees.department_id, employees.employee_order/i.test(message)) return json({error:"Department roster changed. Reload and preview the import again."},409);
      return json({error:"Bulk import failed. The database transaction was rolled back; no partial import was accepted."},409);
    }
  }
  if (url.pathname === "/api/employees" && request.method === "GET") {
    const department = url.searchParams.get("department");
    const status = url.searchParams.get("status") ?? "ACTIVE";
    if (department && !["PRIMARY","SECONDARY"].includes(department)) return json({error:"Invalid department"},400);
    if (!["ACTIVE","RETIRED","RELEASED","ALL"].includes(status)) return json({error:"Invalid status"},400);
    const result = await env.DB.prepare(`
      SELECT e.id,e.sevarth_id,e.employee_order,e.full_name_mr,e.designation_code,
        e.employee_class,e.gender,e.mobile,e.date_of_birth,e.appointment_date,
        e.salary_effective_month,e.status,e.retirement_date,e.retirement_reason,
        d.code AS department_code,e.row_version
      FROM employees e JOIN departments d ON d.id=e.department_id
      WHERE (?1 IS NULL OR d.code=?1) AND (?2='ALL' OR e.status=?2)
      ORDER BY d.code,e.employee_order,e.full_name_mr
    `).bind(department,status).all();
    return json({ employees: result.results ?? [] });
  }
  if (url.pathname === "/api/employees/pay-bank-import/preview" && request.method === "POST") {
    let body: any;
    try { body = await request.json(); } catch { return json({ error: "Invalid JSON." }, 400); }
    const kind = body?.kind as PayBankImportKind;
    if (!["pay", "bank", "pension"].includes(kind)) return json({ error: "kind must be pay, bank, or pension." }, 400);
    let preview;
    try {
      const employeeResult = await env.DB.prepare(
        "SELECT id,sevarth_id,full_name_mr,status,row_version FROM employees"
      ).all<any>();
      const employees: PayBankImportEmployee[] = (employeeResult.results ?? []).map((e: any) => ({
        id: String(e.id), sevarthId: String(e.sevarth_id ?? ""),
        fullNameMr: String(e.full_name_mr ?? ""), status: String(e.status ?? ""),
        rowVersion: Number(e.row_version ?? 0)
      }));
      const table = kind === "pay" ? "employee_pay_history" :
        kind === "bank" ? "employee_bank_history" : "employee_pension_history";
      const dateResult = await env.DB.prepare(
        "SELECT employee_id,effective_from FROM " + table
      ).all<{employee_id:string;effective_from:string}>();
      const dates = new Map<string, string[]>();
      for (const item of dateResult.results ?? []) {
        const list = dates.get(item.employee_id) ?? [];
        list.push(item.effective_from);
        dates.set(item.employee_id, list);
      }
      preview = previewPayBankImport(kind, body?.rows, employees, dates);
    } catch (error) {
      const detail = error instanceof Error ? error.message : "Unknown import preview error";
      return json({ error: "Import Preview तयार करता आले नाही.", detail: detail.slice(0, 180) }, 500);
    }
    return json({ preview, canCommit: preview.valid, message: preview.valid
      ? "Preview वैध आहे. Commit करण्यापूर्वी सर्व नोंदी तपासा."
      : "त्रुटी असलेल्या नोंदी दुरुस्त करून पुन्हा Preview करा." });
  }
  if (url.pathname === "/api/employees/pay-bank-import/commit" && request.method === "POST") {
    let body: any;
    try { body = await request.json(); } catch { return json({error:"Invalid JSON."},400); }
    const kind = body?.kind as PayBankImportKind;
    if (body?.confirm !== true) return json({error:"Explicit confirmation is required before saving."},400);
    if (!["pay","bank","pension"].includes(kind)) return json({error:"Invalid import kind."},400);
    if (!Array.isArray(body?.rows) || body.rows.length < 1 || body.rows.length > 500)
      return json({error:"Import must contain 1 to 500 rows."},400);
    try {
      const employeeResult = await env.DB.prepare(
        "SELECT id,sevarth_id,full_name_mr,status,row_version FROM employees"
      ).all<any>();
      const employees: PayBankImportEmployee[] = (employeeResult.results ?? []).map((e:any)=>({
        id:String(e.id),sevarthId:String(e.sevarth_id??""),fullNameMr:String(e.full_name_mr??""),
        status:String(e.status??""),rowVersion:Number(e.row_version??0)
      }));
      const table = kind==="pay" ? "employee_pay_history" : kind==="bank" ? "employee_bank_history" : "employee_pension_history";
      const dateResult = await env.DB.prepare("SELECT employee_id,effective_from FROM "+table)
        .all<{employee_id:string;effective_from:string}>();
      const dates = new Map<string,string[]>();
      for (const item of dateResult.results??[]) {
        const list=dates.get(item.employee_id)??[]; list.push(item.effective_from); dates.set(item.employee_id,list);
      }
      const preview=previewPayBankImport(kind,body.rows,employees,dates);
      if (!preview.valid) return json({error:"Validation failed; nothing was saved.",preview},422);
      const byId=new Map(employees.map(e=>[e.id,e]));
      const prepared:Array<{row:any;employee:PayBankImportEmployee;prior:string|null;historyId:string;encrypted?:string;gpf?:string|null;dcps?:string|null;pran?:string|null}>=[];
      for(let i=0;i<body.rows.length;i++){
        const row=body.rows[i], p=preview.rows[i], employee=byId.get(p.employeeId!);
        if(!employee || !Number.isSafeInteger(row.baseVersion) || row.baseVersion!==employee.rowVersion)
          return json({error:"Employee version missing or changed. Reload data and preview again.",sevarthId:p.sevarthId},409);
        const latest=await env.DB.prepare("SELECT effective_from FROM "+table+" WHERE employee_id=?1 ORDER BY effective_from DESC LIMIT 1")
          .bind(employee.id).first<{effective_from:string}>();
        if(latest && row.effectiveFrom<=latest.effective_from)
          return json({error:"History changed after Preview. Nothing was saved; preview again.",sevarthId:p.sevarthId},409);
        prepared.push({row,employee,prior:latest?.effective_from??null,historyId:crypto.randomUUID()});
      }
      if(kind!=="pay" && !env.DATA_ENCRYPTION_KEYS && !env.DATA_ENCRYPTION_KEY)
        return json({error:"Sensitive-data encryption is not configured; nothing was saved."},503);
      for(const item of prepared){
        const row=item.row;
        try{
          const encrypt=async(value:string)=>env.DATA_ENCRYPTION_KEYS
            ? await encryptSensitiveValueWithKeyring(value,env.DATA_ENCRYPTION_KEYS)
            : await encryptSensitiveValue(value,env.DATA_ENCRYPTION_KEY!);
          if(kind==="bank") item.encrypted=await encrypt(String(row.accountNumber).trim());
          if(kind==="pension"){
            item.gpf=row.gpfAccount?await encrypt(String(row.gpfAccount).trim()):null;
            item.dcps=row.dcpsAccount?await encrypt(String(row.dcpsAccount).trim()):null;
            item.pran=row.pran?await encrypt(String(row.pran).trim()):null;
          }
        }catch{return json({error:"Encryption failed; no data was saved."},503);}
      }
      const now=new Date().toISOString(), statements:D1PreparedStatement[]=[];
      for(const item of prepared){
        const row=item.row, id=item.employee.id, version=item.employee.rowVersion;
        const endDate=item.prior?new Date(Date.parse(row.effectiveFrom+"T00:00:00Z")-86400000).toISOString().slice(0,10):null;
        statements.push(env.DB.prepare("UPDATE employees SET row_version=row_version+1,updated_at=?1 WHERE id=?2 AND row_version=?3 AND status='ACTIVE'")
          .bind(now,id,version));
        // D1 batch is atomic for SQL errors, but a zero-row CAS UPDATE is not itself an error.
        // Force a SQL error immediately when the employee version/status predicate did not match,
        // so every statement in this batch (including earlier rows) is rolled back.
        statements.push(env.DB.prepare("SELECT CASE WHEN changes()=1 THEN 1 ELSE json_extract('invalid-json','
        if(kind==="pay"){
          statements.push(env.DB.prepare(`INSERT INTO employee_pay_history
            (id,employee_id,effective_from,pay_commission,basic_pay,grade_pay,pay_level,pay_scale,change_reason,approved_by,approved_at)
            VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,'administrator',?10)`)
            .bind(item.historyId,id,row.effectiveFrom,String(row.payCommission).toUpperCase(),row.basicPay,
              String(row.payCommission).toUpperCase()==="6TH_CPC"?row.gradePay:null,row.payLevel??null,String(row.payScale).trim(),String(row.reason).trim(),now));
        }else if(kind==="bank"){
          statements.push(env.DB.prepare(`INSERT INTO employee_bank_history
            (id,employee_id,effective_from,bank_name,branch_name,account_number_encrypted,ifsc,approved_by,approved_at)
            VALUES (?1,?2,?3,?4,?5,?6,?7,'administrator',?8)`)
            .bind(item.historyId,id,String(row.effectiveFrom),String(row.bankName).trim(),String(row.branchName).trim(),item.encrypted,String(row.ifsc).toUpperCase(),now));
        }else{
          statements.push(env.DB.prepare(`INSERT INTO employee_pension_history
            (id,employee_id,effective_from,pension_type,gpf_account_encrypted,dcps_account_encrypted,pran_encrypted,approved_by,approved_at)
            VALUES (?1,?2,?3,?4,?5,?6,?7,'administrator',?8)`)
            .bind(item.historyId,id,row.effectiveFrom,String(row.pensionType).toUpperCase(),item.gpf??null,item.dcps??null,item.pran??null,now));
        }
        statements.push(env.DB.prepare(`INSERT INTO audit_events
          (id,actor_id,entity_type,entity_id,action,after_json,reason,occurred_at)
          VALUES (?1,'administrator',?2,?3,'BULK_HISTORY_IMPORT',?4,?5,?6)`)
          .bind(crypto.randomUUID(),"EMPLOYEE_"+kind.toUpperCase(),id,JSON.stringify({historyId:item.historyId,effectiveFrom:row.effectiveFrom}),String(row.reason).trim(),now));
      }
      await env.DB.batch(statements);
      return json({created:true,kind,imported:prepared.length,employees:prepared.map(x=>({sevarthId:x.employee.sevarthId,employeeName:x.employee.fullNameMr,rowVersion:x.employee.rowVersion+1}))},201);
    }catch(error){
      const detail=error instanceof Error?error.message:"Unknown import commit error";
      return json({error:"Bulk import failed; database transaction was not accepted.",detail:detail.slice(0,180)},409);
    }
  }
  const profileMatch = url.pathname.match(/^\/api\/employees\/([A-Za-z0-9-]+)\/profile$/);
  const historyMatch = url.pathname.match(/^\/api\/employees\/([A-Za-z0-9-]+)\/history\/(pay|bank|pension)$/);
  if (profileMatch && request.method === "GET") {
    const id = profileMatch[1];
    const employee = await env.DB.prepare(`SELECT e.id,e.sevarth_id,e.employee_order,e.full_name_mr,
      e.designation_code,e.employee_class,e.gender,e.mobile,e.date_of_birth,e.appointment_date,
      e.salary_effective_month,e.status,e.retirement_date,e.retirement_reason,e.row_version,
      d.code AS department_code FROM employees e JOIN departments d ON d.id=e.department_id WHERE e.id=?1`)
      .bind(id).first();
    if (!employee) return json({error:"Employee not found."},404);
    const [pay,bank,pension,departmentHistory] = await Promise.all([
      env.DB.prepare("SELECT id,effective_from,effective_to,pay_commission,basic_pay,grade_pay,pay_level,pay_scale,change_reason,approved_by,approved_at FROM employee_pay_history WHERE employee_id=?1 ORDER BY effective_from DESC").bind(id).all(),
      env.DB.prepare("SELECT id,effective_from,effective_to,bank_name,branch_name,ifsc,approved_by,approved_at,1 AS account_on_file FROM employee_bank_history WHERE employee_id=?1 ORDER BY effective_from DESC").bind(id).all(),
      env.DB.prepare("SELECT id,effective_from,effective_to,pension_type,CASE WHEN gpf_account_encrypted IS NULL THEN 0 ELSE 1 END AS has_gpf_account,CASE WHEN dcps_account_encrypted IS NULL THEN 0 ELSE 1 END AS has_dcps_account,CASE WHEN pran_encrypted IS NULL THEN 0 ELSE 1 END AS has_pran,approved_by,approved_at FROM employee_pension_history WHERE employee_id=?1 ORDER BY effective_from DESC").bind(id).all(),
      env.DB.prepare(`SELECT h.id,h.effective_date,h.transfer_reason,h.approved_by,h.approved_at,
        s.code AS from_department_code,s.name_mr AS from_department_name,
        t.code AS to_department_code,t.name_mr AS to_department_name
        FROM employee_department_history h
        JOIN departments s ON s.id=h.from_department_id JOIN departments t ON t.id=h.to_department_id
        WHERE h.employee_id=?1 ORDER BY h.effective_date DESC`).bind(id).all()
    ]);
    return json({employee,payHistory:pay.results ?? [],bankHistory:bank.results ?? [],pensionHistory:pension.results ?? [],departmentHistory:departmentHistory.results ?? []});
  }
  if (historyMatch && request.method === "POST") {
    const id = historyMatch[1], kind = historyMatch[2];
    let body: any;
    try { body = await request.json(); } catch { return json({error:"Invalid JSON"},400); }
    if (!body || typeof body !== "object" || Array.isArray(body) ||
        !Number.isSafeInteger(body.baseVersion) || body.baseVersion < 1 ||
        !validDate(body.effectiveFrom) || typeof body.reason !== "string" || body.reason.trim().length < 3) {
      return json({error:"baseVersion, effectiveFrom and a reason are required."},400);
    }
    const employee = await env.DB.prepare("SELECT row_version,status FROM employees WHERE id=?1").bind(id).first<{row_version:number,status:string}>();
    if (!employee) return json({error:"Employee not found."},404);
    if (employee.status !== "ACTIVE") return json({error:"History cannot be changed for an inactive employee."},409);
    if (employee.row_version !== body.baseVersion) return json({error:"Version conflict.",currentVersion:employee.row_version},409);
    const latest = await env.DB.prepare(`SELECT effective_from FROM employee_${kind}_history WHERE employee_id=?1 ORDER BY effective_from DESC LIMIT 1`).bind(id).first<{effective_from:string}>();
    if (latest && body.effectiveFrom <= latest.effective_from) return json({error:"New history must start after the latest effective date. Past history is immutable."},409);
    const prior = latest?.effective_from ?? null;
    const endDate = prior ? new Date(Date.parse(body.effectiveFrom + "T00:00:00Z") - 86400000).toISOString().slice(0,10) : null;
    const now = new Date().toISOString(), historyId = crypto.randomUUID();
    let insert: D1PreparedStatement;
    if (kind === "pay") {
      if (!["6TH_CPC","7TH_CPC"].includes(body.payCommission) || !Number.isSafeInteger(body.basicPay) || body.basicPay < 0 ||
          (body.payCommission === "6TH_CPC" && (!Number.isSafeInteger(body.gradePay) || body.gradePay < 0)) ||
          (body.payCommission === "7TH_CPC" && body.gradePay != null && body.gradePay !== 0) ||
          (body.payCommission === "7TH_CPC" && (typeof body.payLevel !== "string" || !body.payLevel.trim())) ||
          typeof body.payScale !== "string") return json({error:"Invalid pay history fields for selected pay commission."},400);
      insert = env.DB.prepare(`INSERT INTO employee_pay_history
        (id,employee_id,effective_from,pay_commission,basic_pay,grade_pay,pay_level,pay_scale,change_reason,approved_by,approved_at)
        SELECT ?1,?2,?3,?4,?5,?6,?7,?8,?9,'administrator',?10 WHERE EXISTS (SELECT 1 FROM employees WHERE id=?2 AND row_version=?11 AND status='ACTIVE')`)
        .bind(historyId,id,body.effectiveFrom,body.payCommission,body.basicPay,body.payCommission==="6TH_CPC"?body.gradePay:null,
          body.payLevel ?? null,body.payScale,body.reason.trim(),now,body.baseVersion+1);
    } else if (kind === "bank") {
      if (typeof body.bankName !== "string" || !body.bankName.trim() || typeof body.branchName !== "string" ||
          typeof body.accountNumber !== "string" || !/^[0-9]{6,24}$/.test(body.accountNumber.trim()) ||
          typeof body.ifsc !== "string" || !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(body.ifsc))
        return json({error:"Bank name, branch, 6–24 digit account number and valid IFSC are required."},400);
      if (!env.DATA_ENCRYPTION_KEYS && !env.DATA_ENCRYPTION_KEY) return json({error:"Sensitive-data encryption is not configured."},503);
      let encryptedAccount: string;
      try { encryptedAccount = env.DATA_ENCRYPTION_KEYS ? await encryptSensitiveValueWithKeyring(body.accountNumber,env.DATA_ENCRYPTION_KEYS) : await encryptSensitiveValue(body.accountNumber,env.DATA_ENCRYPTION_KEY!); }
      catch { return json({error:"Sensitive-data encryption failed; no data was saved."},503); }
      insert = env.DB.prepare(`INSERT INTO employee_bank_history
        (id,employee_id,effective_from,bank_name,branch_name,account_number_encrypted,ifsc,approved_by,approved_at)
        SELECT ?1,?2,?3,?4,?5,?6,?7,'administrator',?8 WHERE EXISTS (SELECT 1 FROM employees WHERE id=?2 AND row_version=?9 AND status='ACTIVE')`)
        .bind(historyId,id,body.effectiveFrom,body.bankName.trim(),body.branchName.trim(),encryptedAccount,body.ifsc,now,body.baseVersion+1);
    } else {
      if (!["GPF","DCPS","NPS","NOT_APPLICABLE"].includes(body.pensionType) ||
          (body.pensionType==="GPF" && (typeof body.gpfAccount!=="string" || !body.gpfAccount.trim())) ||
          (body.pensionType==="DCPS" && (typeof body.dcpsAccount!=="string" || !body.dcpsAccount.trim())) ||
          (body.pensionType==="NPS" && (typeof body.pran!=="string" || !body.pran.trim())))
        return json({error:"Pension type and its corresponding account value are required."},400);
      if (!env.DATA_ENCRYPTION_KEYS && !env.DATA_ENCRYPTION_KEY) return json({error:"Sensitive-data encryption is not configured."},503);
      let gpfEncrypted:string|null=null,dcpsEncrypted:string|null=null,pranEncrypted:string|null=null;
      try {
        if(body.gpfAccount) gpfEncrypted=env.DATA_ENCRYPTION_KEYS ? await encryptSensitiveValueWithKeyring(body.gpfAccount,env.DATA_ENCRYPTION_KEYS) : await encryptSensitiveValue(body.gpfAccount,env.DATA_ENCRYPTION_KEY!);
        if(body.dcpsAccount) dcpsEncrypted=env.DATA_ENCRYPTION_KEYS ? await encryptSensitiveValueWithKeyring(body.dcpsAccount,env.DATA_ENCRYPTION_KEYS) : await encryptSensitiveValue(body.dcpsAccount,env.DATA_ENCRYPTION_KEY!);
        if(body.pran) pranEncrypted=env.DATA_ENCRYPTION_KEYS ? await encryptSensitiveValueWithKeyring(body.pran,env.DATA_ENCRYPTION_KEYS) : await encryptSensitiveValue(body.pran,env.DATA_ENCRYPTION_KEY!);
      } catch { return json({error:"Sensitive-data encryption failed; no data was saved."},503); }
      insert = env.DB.prepare(`INSERT INTO employee_pension_history
        (id,employee_id,effective_from,pension_type,gpf_account_encrypted,dcps_account_encrypted,pran_encrypted,approved_by,approved_at)
        SELECT ?1,?2,?3,?4,?5,?6,?7,'administrator',?8 WHERE EXISTS (SELECT 1 FROM employees WHERE id=?2 AND row_version=?9 AND status='ACTIVE')`)
        .bind(historyId,id,body.effectiveFrom,body.pensionType,gpfEncrypted,dcpsEncrypted,pranEncrypted,now,body.baseVersion+1);
    }
    const table = `employee_${kind}_history`;
    const bump = env.DB.prepare("UPDATE employees SET row_version=row_version+1,updated_at=?1 WHERE id=?2 AND row_version=?3 AND status='ACTIVE'")
      .bind(now,id,body.baseVersion);
    const audit = env.DB.prepare(`INSERT INTO audit_events
      (id,actor_id,entity_type,entity_id,action,after_json,reason,occurred_at)
      SELECT ?1,'administrator','EMPLOYEE_${kind.toUpperCase()}',?2,'HISTORY_ADD',?3,?4,?5
      WHERE EXISTS (SELECT 1 FROM employees WHERE id=?2 AND row_version=?6)`)
      .bind(crypto.randomUUID(),id,JSON.stringify({historyId,effectiveFrom:body.effectiveFrom}),body.reason.trim(),now,body.baseVersion+1);
    const guardedPriorUpdate = prior ? env.DB.prepare(`UPDATE ${table} SET effective_to=?1 WHERE employee_id=?2 AND effective_from=?3 AND effective_to IS NULL
      AND EXISTS (SELECT 1 FROM employees WHERE id=?2 AND row_version=?4)`).bind(endDate,id,prior,body.baseVersion+1) : null;
    try {
      const results = await env.DB.batch([bump,...(guardedPriorUpdate?[guardedPriorUpdate]:[]),insert,audit]);
      if (!(results[0]?.meta?.changes ?? 0)) return json({error:"Version conflict; reload employee profile and retry."},409);
      return json({created:true,historyId,kind,rowVersion:body.baseVersion+1},201);
    } catch {
      return json({error:"History write failed; no changes were accepted. Check duplicate effective dates and retry with a fresh profile version."},409);
    }
  }
  const transferMatch = url.pathname.match(/^\/api\/employees\/([A-Za-z0-9-]+)\/department-transfer$/);
  if (transferMatch && request.method === "POST") {
    const id = transferMatch[1];
    let body: {baseVersion:number;sourceDepartmentCode:"PRIMARY"|"SECONDARY";targetDepartmentCode:"PRIMARY"|"SECONDARY";sourceDepartmentVersion:number;targetDepartmentVersion:number;targetEmployeeOrder:number;effectiveDate:string;reason:string};
    try { body = await request.json() as typeof body; } catch { return json({error:"Invalid JSON"},400); }
    if (!body || !Number.isSafeInteger(body.baseVersion) || body.baseVersion<1 ||
        !["PRIMARY","SECONDARY"].includes(body.sourceDepartmentCode) ||
        !["PRIMARY","SECONDARY"].includes(body.targetDepartmentCode) ||
        body.sourceDepartmentCode===body.targetDepartmentCode ||
        !Number.isSafeInteger(body.sourceDepartmentVersion) || body.sourceDepartmentVersion<1 ||
        !Number.isSafeInteger(body.targetDepartmentVersion) || body.targetDepartmentVersion<1 ||
        !Number.isSafeInteger(body.targetEmployeeOrder) || body.targetEmployeeOrder<1 ||
        !validDate(body.effectiveDate) || typeof body.reason!=="string" || body.reason.trim().length<3) {
      return json({error:"Valid employee/department versions, different departments, target order, effective date and reason are required."},400);
    }
    const employee = await env.DB.prepare("SELECT id,department_id,employee_order,row_version,status FROM employees WHERE id=?1").bind(id)
      .first<{id:string;department_id:string;employee_order:number;row_version:number;status:string}>();
    if (!employee) return json({error:"Employee not found."},404);
    if (employee.status!=="ACTIVE") return json({error:"Only active employees can be transferred."},409);
    if (employee.row_version!==body.baseVersion) return json({error:"Employee version conflict.",currentVersion:employee.row_version},409);
    const depts = await env.DB.prepare("SELECT id,code,row_version FROM departments WHERE code IN (?1,?2) AND is_active=1")
      .bind(body.sourceDepartmentCode,body.targetDepartmentCode).all<{id:string;code:string;row_version:number}>();
    const source=depts.results?.find(d=>d.code===body.sourceDepartmentCode), target=depts.results?.find(d=>d.code===body.targetDepartmentCode);
    if (!source || !target || employee.department_id!==source.id) return json({error:"Source department does not match the employee's current department."},409);
    if(source.row_version!==body.sourceDepartmentVersion || target.row_version!==body.targetDepartmentVersion)
      return json({error:"Department roster version conflict.",sourceVersion:source.row_version,targetVersion:target.row_version},409);
    const [sourceRoster,targetRoster]=await Promise.all([
      env.DB.prepare("SELECT id,employee_order FROM employees WHERE department_id=?1 ORDER BY employee_order").bind(source.id).all<{id:string;employee_order:number}>(),
      env.DB.prepare("SELECT id,employee_order FROM employees WHERE department_id=?1 ORDER BY employee_order").bind(target.id).all<{id:string;employee_order:number}>()
    ]);
    const sourceRows=sourceRoster.results??[], targetRows=targetRoster.results??[];
    if(body.targetEmployeeOrder>targetRows.length+1) return json({error:"Target employee order is outside the allowed range."},400);
    const maxOrder=Math.max(0,...sourceRows.map(x=>x.employee_order),...targetRows.map(x=>x.employee_order));
    const offset=maxOrder+sourceRows.length+targetRows.length+10;
    if(!Number.isSafeInteger(offset*2)) return json({error:"Roster order is outside the supported range."},409);
    const now=new Date().toISOString(), nextSource=source.row_version+1,nextTarget=target.row_version+1;
    const statements:D1PreparedStatement[]=[
      env.DB.prepare(`UPDATE departments SET row_version=row_version+1
        WHERE id IN (?1,?2) AND (
          (id=?1 AND row_version=?3) OR (id=?2 AND row_version=?4)
        ) AND (SELECT COUNT(*) FROM departments WHERE id IN (?1,?2) AND
          ((id=?1 AND row_version=?3) OR (id=?2 AND row_version=?4)))=2`)
        .bind(source.id,target.id,body.sourceDepartmentVersion,body.targetDepartmentVersion),
      env.DB.prepare("UPDATE employees SET employee_order=employee_order+?1 WHERE department_id=?2 AND EXISTS (SELECT 1 FROM departments WHERE id=?2 AND row_version=?3) AND EXISTS (SELECT 1 FROM departments WHERE id=?4 AND row_version=?5)")
        .bind(offset,source.id,nextSource,target.id,nextTarget),
      env.DB.prepare("UPDATE employees SET employee_order=employee_order+?1 WHERE department_id=?2 AND EXISTS (SELECT 1 FROM departments WHERE id=?3 AND row_version=?4) AND EXISTS (SELECT 1 FROM departments WHERE id=?5 AND row_version=?6)")
        .bind(offset,target.id,source.id,nextSource,target.id,nextTarget)
    ];
    const remainingSource=sourceRows.filter(x=>x.id!==id);
    remainingSource.forEach((row,index)=>statements.push(
      env.DB.prepare("UPDATE employees SET employee_order=?1 WHERE id=?2 AND department_id=?3 AND employee_order>?4").bind(index+1,row.id,source.id,maxOrder)
    ));
    statements.push(env.DB.prepare("UPDATE employees SET department_id=?1,employee_order=?2,row_version=row_version+1,updated_at=?3 WHERE id=?4 AND department_id=?5 AND row_version=?6 AND status='ACTIVE'")
      .bind(target.id,offset*2,now,id,source.id,body.baseVersion));
    const targetFinal=[...targetRows.map(x=>x.id)];
    targetFinal.splice(body.targetEmployeeOrder-1,0,id);
    targetFinal.forEach((employeeId,index)=>{
      if(employeeId!==id) statements.push(env.DB.prepare("UPDATE employees SET employee_order=?1 WHERE id=?2 AND department_id=?3 AND employee_order>?4")
        .bind(index+1,employeeId,target.id,maxOrder));
    });
    statements.push(env.DB.prepare("UPDATE employees SET employee_order=?1 WHERE id=?2 AND department_id=?3 AND employee_order=?4")
      .bind(body.targetEmployeeOrder,id,target.id,offset*2));
    const historyId=crypto.randomUUID();
    statements.push(env.DB.prepare(`INSERT INTO employee_department_history
      (id,employee_id,from_department_id,to_department_id,effective_date,transfer_reason,approved_by,approved_at)
      SELECT ?1,?2,?3,?4,?5,?6,'administrator',?7
      WHERE EXISTS (SELECT 1 FROM employees WHERE id=?2 AND department_id=?4 AND row_version=?8)`)
      .bind(historyId,id,source.id,target.id,body.effectiveDate,body.reason.trim(),now,body.baseVersion+1));
    statements.push(env.DB.prepare(`INSERT INTO audit_events
      (id,actor_id,entity_type,entity_id,action,before_json,after_json,reason,occurred_at)
      SELECT ?1,'administrator','EMPLOYEE',?2,'DEPARTMENT_TRANSFER',?3,?4,?5,?6
      WHERE EXISTS (SELECT 1 FROM employees WHERE id=?2 AND department_id=?7 AND row_version=?8)`)
      .bind(crypto.randomUUID(),id,JSON.stringify({departmentCode:body.sourceDepartmentCode,employeeOrder:employee.employee_order}),
        JSON.stringify({departmentCode:body.targetDepartmentCode,employeeOrder:body.targetEmployeeOrder,effectiveDate:body.effectiveDate}),
        body.reason.trim(),now,target.id,body.baseVersion+1));
    try {
      const results=await env.DB.batch(statements);
      if(!(results[0]?.meta?.changes??0) || !(results[1]?.meta?.changes??0) || !(results[3+remainingSource.length]?.meta?.changes??0))
        return json({error:"Transfer version conflict; reload both department rosters and employee profile."},409);
      return json({transferred:true,id,from:body.sourceDepartmentCode,to:body.targetDepartmentCode,
        employeeRowVersion:body.baseVersion+1,sourceDepartmentVersion:nextSource,targetDepartmentVersion:nextTarget,historyId});
    } catch {
      return json({error:"Department transfer failed; no changes were accepted. Check effective date and reload both rosters."},409);
    }
  }
  const reorderMatch = url.pathname.match(/^\/api\/departments\/(PRIMARY|SECONDARY)\/employees\/reorder$/);
  if (reorderMatch && request.method === "POST") {
    let body: {baseVersion:number; employeeIds:string[]};
    try { body = await request.json() as typeof body; } catch { return json({error:"Invalid JSON"},400); }
    if (!body || !Number.isSafeInteger(body.baseVersion) || body.baseVersion < 1 ||
        !Array.isArray(body.employeeIds) || body.employeeIds.some((id) => typeof id !== "string" || !id.trim()) ||
        new Set(body.employeeIds).size !== body.employeeIds.length) {
      return json({error:"baseVersion and a unique ordered employeeIds array are required."},400);
    }
    const departmentCode = reorderMatch[1];
    const department = await env.DB.prepare("SELECT id,row_version FROM departments WHERE code=?1 AND is_active=1")
      .bind(departmentCode).first<{id:string;row_version:number}>();
    if (!department) return json({error:"Department not found."},404);
    if (department.row_version !== body.baseVersion) return json({error:"Department roster version conflict.",currentVersion:department.row_version},409);
    const roster = await env.DB.prepare("SELECT id FROM employees WHERE department_id=?1 ORDER BY employee_order").bind(department.id).all<{id:string}>();
    const currentIds = (roster.results ?? []).map((row) => row.id);
    if (currentIds.length !== body.employeeIds.length || currentIds.some((id) => !body.employeeIds.includes(id))) {
      return json({error:"The submitted order must contain every employee in this department exactly once. Reload the roster."},409);
    }
    const nextVersion = body.baseVersion + 1;
    const statements: D1PreparedStatement[] = [
      env.DB.prepare("UPDATE departments SET row_version=row_version+1 WHERE id=?1 AND row_version=?2 AND is_active=1")
        .bind(department.id,body.baseVersion),
      env.DB.prepare("UPDATE employees SET employee_order=-employee_order WHERE department_id=?1 AND EXISTS (SELECT 1 FROM departments WHERE id=?1 AND row_version=?2)")
        .bind(department.id,nextVersion)
    ];
    body.employeeIds.forEach((employeeId,index) => {
      statements.push(env.DB.prepare("UPDATE employees SET employee_order=?1 WHERE id=?2 AND department_id=?3 AND EXISTS (SELECT 1 FROM departments WHERE id=?3 AND row_version=?4)")
        .bind(index+1,employeeId,department.id,nextVersion));
    });
    const now = new Date().toISOString();
    statements.push(env.DB.prepare(`INSERT INTO audit_events
      (id,actor_id,entity_type,entity_id,action,after_json,reason,occurred_at)
      SELECT ?1,'administrator','DEPARTMENT',?2,'EMPLOYEE_REORDER',?3,'Administrator-approved roster reorder',?4
      WHERE EXISTS (SELECT 1 FROM departments WHERE id=?2 AND row_version=?5)`)
      .bind(crypto.randomUUID(),department.id,JSON.stringify({employeeIds:body.employeeIds}),now,nextVersion));
    try {
      const results = await env.DB.batch(statements);
      if (!(results[0]?.meta?.changes ?? 0)) return json({error:"Department roster version conflict; reload and retry."},409);
      return json({updated:true,department:departmentCode,rowVersion:nextVersion,count:body.employeeIds.length});
    } catch {
      return json({error:"Roster reorder failed; no changes were accepted. Reload the department roster and retry."},409);
    }
  }
  const employeeMatch = url.pathname.match(/^\/api\/employees\/([A-Za-z0-9-]+)$/);
  const lifecycleMatch = url.pathname.match(/^\/api\/employees\/([A-Za-z0-9-]+)\/lifecycle$/);
  if (employeeMatch && request.method === "PUT") {
    const id = employeeMatch[1];
    let body: EmployeeUpdate;
    try { body = await request.json() as EmployeeUpdate; } catch { return json({error:"Invalid JSON"},400); }
    const errors = validateEmployee(body, true);
    if (errors.length) return json({error:"Validation failed",details:errors},400);
    const department = await env.DB.prepare("SELECT id FROM departments WHERE code=?1 AND is_active=1")
      .bind(body.departmentCode).first<{id:string}>();
    if (!department) return json({error:"Department is not configured"},409);
    const currentEmployee = await env.DB.prepare("SELECT department_id,employee_order FROM employees WHERE id=?1 AND status='ACTIVE'")
      .bind(id).first<{department_id:string;employee_order:number}>();
    if (!currentEmployee) return json({error:"Employee not found or inactive."},404);
    if (currentEmployee.department_id !== department.id || currentEmployee.employee_order !== body.employeeOrder) {
      return json({error:"Department transfer and employee reordering must use their dedicated controlled workflows."},409);
    }
    const now = new Date().toISOString();
    const updated = env.DB.prepare(`UPDATE employees SET
      sevarth_id=?1,department_id=?2,employee_order=?3,full_name_mr=?4,designation_code=?5,
      employee_class=?6,gender=?7,mobile=?8,date_of_birth=?9,appointment_date=?10,
      salary_effective_month=?11,row_version=row_version+1,updated_at=?12
      WHERE id=?13 AND row_version=?14 AND status='ACTIVE'`)
      .bind(body.sevarthId.trim(),department.id,body.employeeOrder,body.fullNameMr.trim(),
        body.designationCode,body.employeeClass,body.gender ?? null,body.mobile ?? null,
        body.dateOfBirth,body.appointmentDate,body.salaryEffectiveMonth,now,id,body.baseVersion);
    const audit = env.DB.prepare(`INSERT INTO audit_events
      (id,actor_id,entity_type,entity_id,action,after_json,reason,occurred_at)
      SELECT ?1,'administrator','EMPLOYEE',?2,'UPDATE',?3,'Administrator-approved master update',?4
      WHERE EXISTS (SELECT 1 FROM employees WHERE id=?2 AND row_version=?5)`)
      .bind(crypto.randomUUID(),id,JSON.stringify(body),now,body.baseVersion+1);
    const results = await env.DB.batch([updated,audit]);
    if (!(results[0]?.meta?.changes ?? 0)) {
      const current = await env.DB.prepare("SELECT row_version,status FROM employees WHERE id=?1").bind(id).first<{row_version:number,status:string}>();
      return current ? json({error:"Version conflict or employee is not active.",currentVersion:current.row_version,status:current.status},409)
        : json({error:"Employee not found."},404);
    }
    return json({updated:true,id,rowVersion:body.baseVersion+1});
  }
  if (lifecycleMatch && request.method === "POST") {
    const id = lifecycleMatch[1];
    let body: {baseVersion:number;status:"RETIRED"|"RELEASED";effectiveDate:string;reason:string};
    try { body = await request.json() as typeof body; } catch { return json({error:"Invalid JSON"},400); }
    if (!Number.isSafeInteger(body.baseVersion) || body.baseVersion < 1 ||
        !["RETIRED","RELEASED"].includes(body.status) || !validDate(body.effectiveDate) ||
        typeof body.reason !== "string" || body.reason.trim().length < 3) {
      return json({error:"Valid baseVersion, status, effectiveDate and reason are required."},400);
    }
    const now = new Date().toISOString();
    const result = env.DB.prepare(`UPDATE employees SET status=?1,retirement_date=?2,
      retirement_reason=?3,row_version=row_version+1,updated_at=?4
      WHERE id=?5 AND row_version=?6 AND status='ACTIVE'`)
      .bind(body.status,body.effectiveDate,body.reason.trim(),now,id,body.baseVersion);
    const audit = env.DB.prepare(`INSERT INTO audit_events
      (id,actor_id,entity_type,entity_id,action,after_json,reason,occurred_at)
      SELECT ?1,'administrator','EMPLOYEE',?2,?3,?4,?5,?6
      WHERE EXISTS (SELECT 1 FROM employees WHERE id=?2 AND row_version=?7)`)
      .bind(crypto.randomUUID(),id,body.status,JSON.stringify(body),body.reason.trim(),now,body.baseVersion+1);
    const results = await env.DB.batch([result,audit]);
    if (!(results[0]?.meta?.changes ?? 0)) {
      const current = await env.DB.prepare("SELECT row_version,status FROM employees WHERE id=?1").bind(id).first<{row_version:number,status:string}>();
      return current ? json({error:"Version conflict or employee is not active.",currentVersion:current.row_version,status:current.status},409)
        : json({error:"Employee not found."},404);
    }
    return json({updated:true,id,status:body.status,rowVersion:body.baseVersion+1});
  }
  if (url.pathname === "/api/employees" && request.method === "POST") {
    let body: EmployeeCreate;
    try { body = await request.json() as EmployeeCreate; } catch { return json({error:"Invalid JSON"},400); }
    const errors = validateEmployee(body);
    if (errors.length) return json({error:"Validation failed",details:errors},400);
    const department = await env.DB.prepare("SELECT id FROM departments WHERE code=?1 AND is_active=1")
      .bind(body.departmentCode).first<{id:string}>();
    if (!department) return json({error:"Department is not configured"},409);
    const departmentVersion = await env.DB.prepare("SELECT row_version FROM departments WHERE id=?1")
      .bind(department.id).first<{row_version:number}>();
    if (!departmentVersion) return json({error:"Department not found."},404);
    const rosterResult = await env.DB.prepare("SELECT id,employee_order,row_version FROM employees WHERE department_id=?1 ORDER BY employee_order")
      .bind(department.id).all<{id:string;employee_order:number;row_version:number}>();
    const roster = rosterResult.results ?? [];
    if (body.employeeOrder > roster.length + 1) return json({error:"Employee order must be between 1 and the next available position."},400);
    if (roster.some((row,index)=>row.employee_order!==index+1))
      return json({error:"Department roster order is not contiguous. Repair roster ordering before adding an employee."},409);
    const departmentNextVersion = departmentVersion.row_version + 1;
    const now = new Date().toISOString();
    const affected = roster.filter(row=>row.employee_order>=body.employeeOrder);
    const statements:D1PreparedStatement[] = [
      env.DB.prepare("UPDATE departments SET row_version=row_version+1 WHERE id=?1 AND row_version=?2")
        .bind(department.id,departmentVersion.row_version),
      env.DB.prepare("UPDATE employees SET employee_order=-employee_order,row_version=row_version+1,updated_at=?1 WHERE department_id=?2 AND employee_order>=?3 AND EXISTS (SELECT 1 FROM departments WHERE id=?2 AND row_version=?4)")
        .bind(now,department.id,body.employeeOrder,departmentNextVersion),
      env.DB.prepare("UPDATE employees SET employee_order=-employee_order+1 WHERE department_id=?1 AND employee_order<0 AND EXISTS (SELECT 1 FROM departments WHERE id=?1 AND row_version=?2)")
        .bind(department.id,departmentNextVersion),
      env.DB.prepare(`INSERT INTO employees
        (id,sevarth_id,department_id,employee_order,full_name_mr,designation_code,employee_class,
         gender,mobile,date_of_birth,appointment_date,salary_effective_month,status,retirement_date,
         retirement_reason,row_version,created_at,updated_at)
        SELECT ?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,1,?16,?16
        WHERE EXISTS (SELECT 1 FROM departments WHERE id=?3 AND row_version=?17)`)
        .bind(body.id,body.sevarthId.trim(),department.id,body.employeeOrder,body.fullNameMr.trim(),
          body.designationCode,body.employeeClass,body.gender ?? null,body.mobile ?? null,
          body.dateOfBirth,body.appointmentDate,body.salaryEffectiveMonth,body.status ?? "ACTIVE",
          body.retirementDate ?? null,body.retirementReason ?? null,now,departmentNextVersion),
      env.DB.prepare(`INSERT INTO employee_department_history
        (id,employee_id,from_department_id,to_department_id,effective_date,transfer_reason,approved_by,approved_at)
        SELECT ?1,?2,?3,?3,?4,'Initial department assignment','administrator',?5
        WHERE EXISTS (SELECT 1 FROM employees WHERE id=?2)`)
        .bind(crypto.randomUUID(),body.id,department.id,body.appointmentDate,now),
      env.DB.prepare(`INSERT INTO audit_events
        (id,actor_id,entity_type,entity_id,action,after_json,occurred_at)
        SELECT ?1,'administrator','EMPLOYEE',?2,'CREATE',?3,?4
        WHERE EXISTS (SELECT 1 FROM employees WHERE id=?2)`)
        .bind(crypto.randomUUID(),body.id,JSON.stringify(body),now)
    ];
    for (const row of affected) {
      statements.push(env.DB.prepare(`INSERT INTO audit_events
        (id,actor_id,entity_type,entity_id,action,before_json,after_json,reason,occurred_at)
        SELECT ?1,'administrator','EMPLOYEE',?2,'ORDER_SHIFT',?3,?4,'Employee inserted before this employee',?5
        WHERE EXISTS (SELECT 1 FROM employees WHERE id=?2 AND row_version=?6)`)
        .bind(crypto.randomUUID(),row.id,JSON.stringify({employeeOrder:row.employee_order}),
          JSON.stringify({employeeOrder:row.employee_order+1}),now,row.row_version+1));
    }
    try {
      const results = await env.DB.batch(statements);
      if (!(results[0]?.meta?.changes ?? 0) || !(results[3]?.meta?.changes ?? 0))
        return json({error:"Department roster changed; reload and retry employee creation."},409);
      return json({created:true,id:body.id,employeeOrder:body.employeeOrder,
        departmentRowVersion:departmentNextVersion,shiftedEmployees:affected.length},201);
    } catch (error) {
      const message = String(error);
      if (/UNIQUE constraint failed: employees.sevarth_id/i.test(message)) return json({error:"Sevarth ID already exists."},409);
      if (/UNIQUE constraint failed/i.test(message)) return json({error:"Duplicate employee or ordering constraint."},409);
      return json({error:"Could not create employee."},500);
    }
  }
  return json({error:"Not found"},404);
 }
};
) END"));
        if(item.prior) {
          statements.push(env.DB.prepare("UPDATE "+table+" SET effective_to=?1 WHERE employee_id=?2 AND effective_from=?3 AND effective_to IS NULL")
            .bind(endDate,id,item.prior));
          // The previous open history row must be closed exactly once or the batch must roll back.
          statements.push(env.DB.prepare("SELECT CASE WHEN changes()=1 THEN 1 ELSE json_extract('invalid-json','
        if(kind==="pay"){
          statements.push(env.DB.prepare(`INSERT INTO employee_pay_history
            (id,employee_id,effective_from,pay_commission,basic_pay,grade_pay,pay_level,pay_scale,change_reason,approved_by,approved_at)
            VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,'administrator',?10)`)
            .bind(item.historyId,id,row.effectiveFrom,String(row.payCommission).toUpperCase(),row.basicPay,
              String(row.payCommission).toUpperCase()==="6TH_CPC"?row.gradePay:null,row.payLevel??null,String(row.payScale).trim(),String(row.reason).trim(),now));
        }else if(kind==="bank"){
          statements.push(env.DB.prepare(`INSERT INTO employee_bank_history
            (id,employee_id,effective_from,bank_name,branch_name,account_number_encrypted,ifsc,approved_by,approved_at)
            VALUES (?1,?2,?3,?4,?5,?6,?7,'administrator',?8)`)
            .bind(item.historyId,id,String(row.effectiveFrom),String(row.bankName).trim(),String(row.branchName).trim(),item.encrypted,String(row.ifsc).toUpperCase(),now));
        }else{
          statements.push(env.DB.prepare(`INSERT INTO employee_pension_history
            (id,employee_id,effective_from,pension_type,gpf_account_encrypted,dcps_account_encrypted,pran_encrypted,approved_by,approved_at)
            VALUES (?1,?2,?3,?4,?5,?6,?7,'administrator',?8)`)
            .bind(item.historyId,id,row.effectiveFrom,String(row.pensionType).toUpperCase(),item.gpf??null,item.dcps??null,item.pran??null,now));
        }
        statements.push(env.DB.prepare(`INSERT INTO audit_events
          (id,actor_id,entity_type,entity_id,action,after_json,reason,occurred_at)
          VALUES (?1,'administrator',?2,?3,'BULK_HISTORY_IMPORT',?4,?5,?6)`)
          .bind(crypto.randomUUID(),"EMPLOYEE_"+kind.toUpperCase(),id,JSON.stringify({historyId:item.historyId,effectiveFrom:row.effectiveFrom}),String(row.reason).trim(),now));
      }
      const results=await env.DB.batch(statements);
      let resultIndex=0;
      for(const item of prepared){
        const changes=results[resultIndex]?.meta?.changes??0;
        if(changes!==1) return json({error:"Concurrent update detected. Reload and verify database before retrying."},409);
        resultIndex+=1+(item.prior?1:0)+2;
      }
      return json({created:true,kind,imported:prepared.length,employees:prepared.map(x=>({sevarthId:x.employee.sevarthId,employeeName:x.employee.fullNameMr,rowVersion:x.employee.rowVersion+1}))},201);
    }catch(error){
      const detail=error instanceof Error?error.message:"Unknown import commit error";
      return json({error:"Bulk import failed; database transaction was not accepted.",detail:detail.slice(0,180)},409);
    }
  }
  const profileMatch = url.pathname.match(/^\/api\/employees\/([A-Za-z0-9-]+)\/profile$/);
  const historyMatch = url.pathname.match(/^\/api\/employees\/([A-Za-z0-9-]+)\/history\/(pay|bank|pension)$/);
  if (profileMatch && request.method === "GET") {
    const id = profileMatch[1];
    const employee = await env.DB.prepare(`SELECT e.id,e.sevarth_id,e.employee_order,e.full_name_mr,
      e.designation_code,e.employee_class,e.gender,e.mobile,e.date_of_birth,e.appointment_date,
      e.salary_effective_month,e.status,e.retirement_date,e.retirement_reason,e.row_version,
      d.code AS department_code FROM employees e JOIN departments d ON d.id=e.department_id WHERE e.id=?1`)
      .bind(id).first();
    if (!employee) return json({error:"Employee not found."},404);
    const [pay,bank,pension,departmentHistory] = await Promise.all([
      env.DB.prepare("SELECT id,effective_from,effective_to,pay_commission,basic_pay,grade_pay,pay_level,pay_scale,change_reason,approved_by,approved_at FROM employee_pay_history WHERE employee_id=?1 ORDER BY effective_from DESC").bind(id).all(),
      env.DB.prepare("SELECT id,effective_from,effective_to,bank_name,branch_name,ifsc,approved_by,approved_at,1 AS account_on_file FROM employee_bank_history WHERE employee_id=?1 ORDER BY effective_from DESC").bind(id).all(),
      env.DB.prepare("SELECT id,effective_from,effective_to,pension_type,CASE WHEN gpf_account_encrypted IS NULL THEN 0 ELSE 1 END AS has_gpf_account,CASE WHEN dcps_account_encrypted IS NULL THEN 0 ELSE 1 END AS has_dcps_account,CASE WHEN pran_encrypted IS NULL THEN 0 ELSE 1 END AS has_pran,approved_by,approved_at FROM employee_pension_history WHERE employee_id=?1 ORDER BY effective_from DESC").bind(id).all(),
      env.DB.prepare(`SELECT h.id,h.effective_date,h.transfer_reason,h.approved_by,h.approved_at,
        s.code AS from_department_code,s.name_mr AS from_department_name,
        t.code AS to_department_code,t.name_mr AS to_department_name
        FROM employee_department_history h
        JOIN departments s ON s.id=h.from_department_id JOIN departments t ON t.id=h.to_department_id
        WHERE h.employee_id=?1 ORDER BY h.effective_date DESC`).bind(id).all()
    ]);
    return json({employee,payHistory:pay.results ?? [],bankHistory:bank.results ?? [],pensionHistory:pension.results ?? [],departmentHistory:departmentHistory.results ?? []});
  }
  if (historyMatch && request.method === "POST") {
    const id = historyMatch[1], kind = historyMatch[2];
    let body: any;
    try { body = await request.json(); } catch { return json({error:"Invalid JSON"},400); }
    if (!body || typeof body !== "object" || Array.isArray(body) ||
        !Number.isSafeInteger(body.baseVersion) || body.baseVersion < 1 ||
        !validDate(body.effectiveFrom) || typeof body.reason !== "string" || body.reason.trim().length < 3) {
      return json({error:"baseVersion, effectiveFrom and a reason are required."},400);
    }
    const employee = await env.DB.prepare("SELECT row_version,status FROM employees WHERE id=?1").bind(id).first<{row_version:number,status:string}>();
    if (!employee) return json({error:"Employee not found."},404);
    if (employee.status !== "ACTIVE") return json({error:"History cannot be changed for an inactive employee."},409);
    if (employee.row_version !== body.baseVersion) return json({error:"Version conflict.",currentVersion:employee.row_version},409);
    const latest = await env.DB.prepare(`SELECT effective_from FROM employee_${kind}_history WHERE employee_id=?1 ORDER BY effective_from DESC LIMIT 1`).bind(id).first<{effective_from:string}>();
    if (latest && body.effectiveFrom <= latest.effective_from) return json({error:"New history must start after the latest effective date. Past history is immutable."},409);
    const prior = latest?.effective_from ?? null;
    const endDate = prior ? new Date(Date.parse(body.effectiveFrom + "T00:00:00Z") - 86400000).toISOString().slice(0,10) : null;
    const now = new Date().toISOString(), historyId = crypto.randomUUID();
    let insert: D1PreparedStatement;
    if (kind === "pay") {
      if (!["6TH_CPC","7TH_CPC"].includes(body.payCommission) || !Number.isSafeInteger(body.basicPay) || body.basicPay < 0 ||
          (body.payCommission === "6TH_CPC" && (!Number.isSafeInteger(body.gradePay) || body.gradePay < 0)) ||
          (body.payCommission === "7TH_CPC" && body.gradePay != null && body.gradePay !== 0) ||
          (body.payCommission === "7TH_CPC" && (typeof body.payLevel !== "string" || !body.payLevel.trim())) ||
          typeof body.payScale !== "string") return json({error:"Invalid pay history fields for selected pay commission."},400);
      insert = env.DB.prepare(`INSERT INTO employee_pay_history
        (id,employee_id,effective_from,pay_commission,basic_pay,grade_pay,pay_level,pay_scale,change_reason,approved_by,approved_at)
        SELECT ?1,?2,?3,?4,?5,?6,?7,?8,?9,'administrator',?10 WHERE EXISTS (SELECT 1 FROM employees WHERE id=?2 AND row_version=?11 AND status='ACTIVE')`)
        .bind(historyId,id,body.effectiveFrom,body.payCommission,body.basicPay,body.payCommission==="6TH_CPC"?body.gradePay:null,
          body.payLevel ?? null,body.payScale,body.reason.trim(),now,body.baseVersion+1);
    } else if (kind === "bank") {
      if (typeof body.bankName !== "string" || !body.bankName.trim() || typeof body.branchName !== "string" ||
          typeof body.accountNumber !== "string" || !/^[0-9]{6,24}$/.test(body.accountNumber.trim()) ||
          typeof body.ifsc !== "string" || !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(body.ifsc))
        return json({error:"Bank name, branch, 6–24 digit account number and valid IFSC are required."},400);
      if (!env.DATA_ENCRYPTION_KEYS && !env.DATA_ENCRYPTION_KEY) return json({error:"Sensitive-data encryption is not configured."},503);
      let encryptedAccount: string;
      try { encryptedAccount = env.DATA_ENCRYPTION_KEYS ? await encryptSensitiveValueWithKeyring(body.accountNumber,env.DATA_ENCRYPTION_KEYS) : await encryptSensitiveValue(body.accountNumber,env.DATA_ENCRYPTION_KEY!); }
      catch { return json({error:"Sensitive-data encryption failed; no data was saved."},503); }
      insert = env.DB.prepare(`INSERT INTO employee_bank_history
        (id,employee_id,effective_from,bank_name,branch_name,account_number_encrypted,ifsc,approved_by,approved_at)
        SELECT ?1,?2,?3,?4,?5,?6,?7,'administrator',?8 WHERE EXISTS (SELECT 1 FROM employees WHERE id=?2 AND row_version=?9 AND status='ACTIVE')`)
        .bind(historyId,id,body.effectiveFrom,body.bankName.trim(),body.branchName.trim(),encryptedAccount,body.ifsc,now,body.baseVersion+1);
    } else {
      if (!["GPF","DCPS","NPS","NOT_APPLICABLE"].includes(body.pensionType) ||
          (body.pensionType==="GPF" && (typeof body.gpfAccount!=="string" || !body.gpfAccount.trim())) ||
          (body.pensionType==="DCPS" && (typeof body.dcpsAccount!=="string" || !body.dcpsAccount.trim())) ||
          (body.pensionType==="NPS" && (typeof body.pran!=="string" || !body.pran.trim())))
        return json({error:"Pension type and its corresponding account value are required."},400);
      if (!env.DATA_ENCRYPTION_KEYS && !env.DATA_ENCRYPTION_KEY) return json({error:"Sensitive-data encryption is not configured."},503);
      let gpfEncrypted:string|null=null,dcpsEncrypted:string|null=null,pranEncrypted:string|null=null;
      try {
        if(body.gpfAccount) gpfEncrypted=env.DATA_ENCRYPTION_KEYS ? await encryptSensitiveValueWithKeyring(body.gpfAccount,env.DATA_ENCRYPTION_KEYS) : await encryptSensitiveValue(body.gpfAccount,env.DATA_ENCRYPTION_KEY!);
        if(body.dcpsAccount) dcpsEncrypted=env.DATA_ENCRYPTION_KEYS ? await encryptSensitiveValueWithKeyring(body.dcpsAccount,env.DATA_ENCRYPTION_KEYS) : await encryptSensitiveValue(body.dcpsAccount,env.DATA_ENCRYPTION_KEY!);
        if(body.pran) pranEncrypted=env.DATA_ENCRYPTION_KEYS ? await encryptSensitiveValueWithKeyring(body.pran,env.DATA_ENCRYPTION_KEYS) : await encryptSensitiveValue(body.pran,env.DATA_ENCRYPTION_KEY!);
      } catch { return json({error:"Sensitive-data encryption failed; no data was saved."},503); }
      insert = env.DB.prepare(`INSERT INTO employee_pension_history
        (id,employee_id,effective_from,pension_type,gpf_account_encrypted,dcps_account_encrypted,pran_encrypted,approved_by,approved_at)
        SELECT ?1,?2,?3,?4,?5,?6,?7,'administrator',?8 WHERE EXISTS (SELECT 1 FROM employees WHERE id=?2 AND row_version=?9 AND status='ACTIVE')`)
        .bind(historyId,id,body.effectiveFrom,body.pensionType,gpfEncrypted,dcpsEncrypted,pranEncrypted,now,body.baseVersion+1);
    }
    const table = `employee_${kind}_history`;
    const bump = env.DB.prepare("UPDATE employees SET row_version=row_version+1,updated_at=?1 WHERE id=?2 AND row_version=?3 AND status='ACTIVE'")
      .bind(now,id,body.baseVersion);
    const audit = env.DB.prepare(`INSERT INTO audit_events
      (id,actor_id,entity_type,entity_id,action,after_json,reason,occurred_at)
      SELECT ?1,'administrator','EMPLOYEE_${kind.toUpperCase()}',?2,'HISTORY_ADD',?3,?4,?5
      WHERE EXISTS (SELECT 1 FROM employees WHERE id=?2 AND row_version=?6)`)
      .bind(crypto.randomUUID(),id,JSON.stringify({historyId,effectiveFrom:body.effectiveFrom}),body.reason.trim(),now,body.baseVersion+1);
    const guardedPriorUpdate = prior ? env.DB.prepare(`UPDATE ${table} SET effective_to=?1 WHERE employee_id=?2 AND effective_from=?3 AND effective_to IS NULL
      AND EXISTS (SELECT 1 FROM employees WHERE id=?2 AND row_version=?4)`).bind(endDate,id,prior,body.baseVersion+1) : null;
    try {
      const results = await env.DB.batch([bump,...(guardedPriorUpdate?[guardedPriorUpdate]:[]),insert,audit]);
      if (!(results[0]?.meta?.changes ?? 0)) return json({error:"Version conflict; reload employee profile and retry."},409);
      return json({created:true,historyId,kind,rowVersion:body.baseVersion+1},201);
    } catch {
      return json({error:"History write failed; no changes were accepted. Check duplicate effective dates and retry with a fresh profile version."},409);
    }
  }
  const transferMatch = url.pathname.match(/^\/api\/employees\/([A-Za-z0-9-]+)\/department-transfer$/);
  if (transferMatch && request.method === "POST") {
    const id = transferMatch[1];
    let body: {baseVersion:number;sourceDepartmentCode:"PRIMARY"|"SECONDARY";targetDepartmentCode:"PRIMARY"|"SECONDARY";sourceDepartmentVersion:number;targetDepartmentVersion:number;targetEmployeeOrder:number;effectiveDate:string;reason:string};
    try { body = await request.json() as typeof body; } catch { return json({error:"Invalid JSON"},400); }
    if (!body || !Number.isSafeInteger(body.baseVersion) || body.baseVersion<1 ||
        !["PRIMARY","SECONDARY"].includes(body.sourceDepartmentCode) ||
        !["PRIMARY","SECONDARY"].includes(body.targetDepartmentCode) ||
        body.sourceDepartmentCode===body.targetDepartmentCode ||
        !Number.isSafeInteger(body.sourceDepartmentVersion) || body.sourceDepartmentVersion<1 ||
        !Number.isSafeInteger(body.targetDepartmentVersion) || body.targetDepartmentVersion<1 ||
        !Number.isSafeInteger(body.targetEmployeeOrder) || body.targetEmployeeOrder<1 ||
        !validDate(body.effectiveDate) || typeof body.reason!=="string" || body.reason.trim().length<3) {
      return json({error:"Valid employee/department versions, different departments, target order, effective date and reason are required."},400);
    }
    const employee = await env.DB.prepare("SELECT id,department_id,employee_order,row_version,status FROM employees WHERE id=?1").bind(id)
      .first<{id:string;department_id:string;employee_order:number;row_version:number;status:string}>();
    if (!employee) return json({error:"Employee not found."},404);
    if (employee.status!=="ACTIVE") return json({error:"Only active employees can be transferred."},409);
    if (employee.row_version!==body.baseVersion) return json({error:"Employee version conflict.",currentVersion:employee.row_version},409);
    const depts = await env.DB.prepare("SELECT id,code,row_version FROM departments WHERE code IN (?1,?2) AND is_active=1")
      .bind(body.sourceDepartmentCode,body.targetDepartmentCode).all<{id:string;code:string;row_version:number}>();
    const source=depts.results?.find(d=>d.code===body.sourceDepartmentCode), target=depts.results?.find(d=>d.code===body.targetDepartmentCode);
    if (!source || !target || employee.department_id!==source.id) return json({error:"Source department does not match the employee's current department."},409);
    if(source.row_version!==body.sourceDepartmentVersion || target.row_version!==body.targetDepartmentVersion)
      return json({error:"Department roster version conflict.",sourceVersion:source.row_version,targetVersion:target.row_version},409);
    const [sourceRoster,targetRoster]=await Promise.all([
      env.DB.prepare("SELECT id,employee_order FROM employees WHERE department_id=?1 ORDER BY employee_order").bind(source.id).all<{id:string;employee_order:number}>(),
      env.DB.prepare("SELECT id,employee_order FROM employees WHERE department_id=?1 ORDER BY employee_order").bind(target.id).all<{id:string;employee_order:number}>()
    ]);
    const sourceRows=sourceRoster.results??[], targetRows=targetRoster.results??[];
    if(body.targetEmployeeOrder>targetRows.length+1) return json({error:"Target employee order is outside the allowed range."},400);
    const maxOrder=Math.max(0,...sourceRows.map(x=>x.employee_order),...targetRows.map(x=>x.employee_order));
    const offset=maxOrder+sourceRows.length+targetRows.length+10;
    if(!Number.isSafeInteger(offset*2)) return json({error:"Roster order is outside the supported range."},409);
    const now=new Date().toISOString(), nextSource=source.row_version+1,nextTarget=target.row_version+1;
    const statements:D1PreparedStatement[]=[
      env.DB.prepare(`UPDATE departments SET row_version=row_version+1
        WHERE id IN (?1,?2) AND (
          (id=?1 AND row_version=?3) OR (id=?2 AND row_version=?4)
        ) AND (SELECT COUNT(*) FROM departments WHERE id IN (?1,?2) AND
          ((id=?1 AND row_version=?3) OR (id=?2 AND row_version=?4)))=2`)
        .bind(source.id,target.id,body.sourceDepartmentVersion,body.targetDepartmentVersion),
      env.DB.prepare("UPDATE employees SET employee_order=employee_order+?1 WHERE department_id=?2 AND EXISTS (SELECT 1 FROM departments WHERE id=?2 AND row_version=?3) AND EXISTS (SELECT 1 FROM departments WHERE id=?4 AND row_version=?5)")
        .bind(offset,source.id,nextSource,target.id,nextTarget),
      env.DB.prepare("UPDATE employees SET employee_order=employee_order+?1 WHERE department_id=?2 AND EXISTS (SELECT 1 FROM departments WHERE id=?3 AND row_version=?4) AND EXISTS (SELECT 1 FROM departments WHERE id=?5 AND row_version=?6)")
        .bind(offset,target.id,source.id,nextSource,target.id,nextTarget)
    ];
    const remainingSource=sourceRows.filter(x=>x.id!==id);
    remainingSource.forEach((row,index)=>statements.push(
      env.DB.prepare("UPDATE employees SET employee_order=?1 WHERE id=?2 AND department_id=?3 AND employee_order>?4").bind(index+1,row.id,source.id,maxOrder)
    ));
    statements.push(env.DB.prepare("UPDATE employees SET department_id=?1,employee_order=?2,row_version=row_version+1,updated_at=?3 WHERE id=?4 AND department_id=?5 AND row_version=?6 AND status='ACTIVE'")
      .bind(target.id,offset*2,now,id,source.id,body.baseVersion));
    const targetFinal=[...targetRows.map(x=>x.id)];
    targetFinal.splice(body.targetEmployeeOrder-1,0,id);
    targetFinal.forEach((employeeId,index)=>{
      if(employeeId!==id) statements.push(env.DB.prepare("UPDATE employees SET employee_order=?1 WHERE id=?2 AND department_id=?3 AND employee_order>?4")
        .bind(index+1,employeeId,target.id,maxOrder));
    });
    statements.push(env.DB.prepare("UPDATE employees SET employee_order=?1 WHERE id=?2 AND department_id=?3 AND employee_order=?4")
      .bind(body.targetEmployeeOrder,id,target.id,offset*2));
    const historyId=crypto.randomUUID();
    statements.push(env.DB.prepare(`INSERT INTO employee_department_history
      (id,employee_id,from_department_id,to_department_id,effective_date,transfer_reason,approved_by,approved_at)
      SELECT ?1,?2,?3,?4,?5,?6,'administrator',?7
      WHERE EXISTS (SELECT 1 FROM employees WHERE id=?2 AND department_id=?4 AND row_version=?8)`)
      .bind(historyId,id,source.id,target.id,body.effectiveDate,body.reason.trim(),now,body.baseVersion+1));
    statements.push(env.DB.prepare(`INSERT INTO audit_events
      (id,actor_id,entity_type,entity_id,action,before_json,after_json,reason,occurred_at)
      SELECT ?1,'administrator','EMPLOYEE',?2,'DEPARTMENT_TRANSFER',?3,?4,?5,?6
      WHERE EXISTS (SELECT 1 FROM employees WHERE id=?2 AND department_id=?7 AND row_version=?8)`)
      .bind(crypto.randomUUID(),id,JSON.stringify({departmentCode:body.sourceDepartmentCode,employeeOrder:employee.employee_order}),
        JSON.stringify({departmentCode:body.targetDepartmentCode,employeeOrder:body.targetEmployeeOrder,effectiveDate:body.effectiveDate}),
        body.reason.trim(),now,target.id,body.baseVersion+1));
    try {
      const results=await env.DB.batch(statements);
      if(!(results[0]?.meta?.changes??0) || !(results[1]?.meta?.changes??0) || !(results[3+remainingSource.length]?.meta?.changes??0))
        return json({error:"Transfer version conflict; reload both department rosters and employee profile."},409);
      return json({transferred:true,id,from:body.sourceDepartmentCode,to:body.targetDepartmentCode,
        employeeRowVersion:body.baseVersion+1,sourceDepartmentVersion:nextSource,targetDepartmentVersion:nextTarget,historyId});
    } catch {
      return json({error:"Department transfer failed; no changes were accepted. Check effective date and reload both rosters."},409);
    }
  }
  const reorderMatch = url.pathname.match(/^\/api\/departments\/(PRIMARY|SECONDARY)\/employees\/reorder$/);
  if (reorderMatch && request.method === "POST") {
    let body: {baseVersion:number; employeeIds:string[]};
    try { body = await request.json() as typeof body; } catch { return json({error:"Invalid JSON"},400); }
    if (!body || !Number.isSafeInteger(body.baseVersion) || body.baseVersion < 1 ||
        !Array.isArray(body.employeeIds) || body.employeeIds.some((id) => typeof id !== "string" || !id.trim()) ||
        new Set(body.employeeIds).size !== body.employeeIds.length) {
      return json({error:"baseVersion and a unique ordered employeeIds array are required."},400);
    }
    const departmentCode = reorderMatch[1];
    const department = await env.DB.prepare("SELECT id,row_version FROM departments WHERE code=?1 AND is_active=1")
      .bind(departmentCode).first<{id:string;row_version:number}>();
    if (!department) return json({error:"Department not found."},404);
    if (department.row_version !== body.baseVersion) return json({error:"Department roster version conflict.",currentVersion:department.row_version},409);
    const roster = await env.DB.prepare("SELECT id FROM employees WHERE department_id=?1 ORDER BY employee_order").bind(department.id).all<{id:string}>();
    const currentIds = (roster.results ?? []).map((row) => row.id);
    if (currentIds.length !== body.employeeIds.length || currentIds.some((id) => !body.employeeIds.includes(id))) {
      return json({error:"The submitted order must contain every employee in this department exactly once. Reload the roster."},409);
    }
    const nextVersion = body.baseVersion + 1;
    const statements: D1PreparedStatement[] = [
      env.DB.prepare("UPDATE departments SET row_version=row_version+1 WHERE id=?1 AND row_version=?2 AND is_active=1")
        .bind(department.id,body.baseVersion),
      env.DB.prepare("UPDATE employees SET employee_order=-employee_order WHERE department_id=?1 AND EXISTS (SELECT 1 FROM departments WHERE id=?1 AND row_version=?2)")
        .bind(department.id,nextVersion)
    ];
    body.employeeIds.forEach((employeeId,index) => {
      statements.push(env.DB.prepare("UPDATE employees SET employee_order=?1 WHERE id=?2 AND department_id=?3 AND EXISTS (SELECT 1 FROM departments WHERE id=?3 AND row_version=?4)")
        .bind(index+1,employeeId,department.id,nextVersion));
    });
    const now = new Date().toISOString();
    statements.push(env.DB.prepare(`INSERT INTO audit_events
      (id,actor_id,entity_type,entity_id,action,after_json,reason,occurred_at)
      SELECT ?1,'administrator','DEPARTMENT',?2,'EMPLOYEE_REORDER',?3,'Administrator-approved roster reorder',?4
      WHERE EXISTS (SELECT 1 FROM departments WHERE id=?2 AND row_version=?5)`)
      .bind(crypto.randomUUID(),department.id,JSON.stringify({employeeIds:body.employeeIds}),now,nextVersion));
    try {
      const results = await env.DB.batch(statements);
      if (!(results[0]?.meta?.changes ?? 0)) return json({error:"Department roster version conflict; reload and retry."},409);
      return json({updated:true,department:departmentCode,rowVersion:nextVersion,count:body.employeeIds.length});
    } catch {
      return json({error:"Roster reorder failed; no changes were accepted. Reload the department roster and retry."},409);
    }
  }
  const employeeMatch = url.pathname.match(/^\/api\/employees\/([A-Za-z0-9-]+)$/);
  const lifecycleMatch = url.pathname.match(/^\/api\/employees\/([A-Za-z0-9-]+)\/lifecycle$/);
  if (employeeMatch && request.method === "PUT") {
    const id = employeeMatch[1];
    let body: EmployeeUpdate;
    try { body = await request.json() as EmployeeUpdate; } catch { return json({error:"Invalid JSON"},400); }
    const errors = validateEmployee(body, true);
    if (errors.length) return json({error:"Validation failed",details:errors},400);
    const department = await env.DB.prepare("SELECT id FROM departments WHERE code=?1 AND is_active=1")
      .bind(body.departmentCode).first<{id:string}>();
    if (!department) return json({error:"Department is not configured"},409);
    const currentEmployee = await env.DB.prepare("SELECT department_id,employee_order FROM employees WHERE id=?1 AND status='ACTIVE'")
      .bind(id).first<{department_id:string;employee_order:number}>();
    if (!currentEmployee) return json({error:"Employee not found or inactive."},404);
    if (currentEmployee.department_id !== department.id || currentEmployee.employee_order !== body.employeeOrder) {
      return json({error:"Department transfer and employee reordering must use their dedicated controlled workflows."},409);
    }
    const now = new Date().toISOString();
    const updated = env.DB.prepare(`UPDATE employees SET
      sevarth_id=?1,department_id=?2,employee_order=?3,full_name_mr=?4,designation_code=?5,
      employee_class=?6,gender=?7,mobile=?8,date_of_birth=?9,appointment_date=?10,
      salary_effective_month=?11,row_version=row_version+1,updated_at=?12
      WHERE id=?13 AND row_version=?14 AND status='ACTIVE'`)
      .bind(body.sevarthId.trim(),department.id,body.employeeOrder,body.fullNameMr.trim(),
        body.designationCode,body.employeeClass,body.gender ?? null,body.mobile ?? null,
        body.dateOfBirth,body.appointmentDate,body.salaryEffectiveMonth,now,id,body.baseVersion);
    const audit = env.DB.prepare(`INSERT INTO audit_events
      (id,actor_id,entity_type,entity_id,action,after_json,reason,occurred_at)
      SELECT ?1,'administrator','EMPLOYEE',?2,'UPDATE',?3,'Administrator-approved master update',?4
      WHERE EXISTS (SELECT 1 FROM employees WHERE id=?2 AND row_version=?5)`)
      .bind(crypto.randomUUID(),id,JSON.stringify(body),now,body.baseVersion+1);
    const results = await env.DB.batch([updated,audit]);
    if (!(results[0]?.meta?.changes ?? 0)) {
      const current = await env.DB.prepare("SELECT row_version,status FROM employees WHERE id=?1").bind(id).first<{row_version:number,status:string}>();
      return current ? json({error:"Version conflict or employee is not active.",currentVersion:current.row_version,status:current.status},409)
        : json({error:"Employee not found."},404);
    }
    return json({updated:true,id,rowVersion:body.baseVersion+1});
  }
  if (lifecycleMatch && request.method === "POST") {
    const id = lifecycleMatch[1];
    let body: {baseVersion:number;status:"RETIRED"|"RELEASED";effectiveDate:string;reason:string};
    try { body = await request.json() as typeof body; } catch { return json({error:"Invalid JSON"},400); }
    if (!Number.isSafeInteger(body.baseVersion) || body.baseVersion < 1 ||
        !["RETIRED","RELEASED"].includes(body.status) || !validDate(body.effectiveDate) ||
        typeof body.reason !== "string" || body.reason.trim().length < 3) {
      return json({error:"Valid baseVersion, status, effectiveDate and reason are required."},400);
    }
    const now = new Date().toISOString();
    const result = env.DB.prepare(`UPDATE employees SET status=?1,retirement_date=?2,
      retirement_reason=?3,row_version=row_version+1,updated_at=?4
      WHERE id=?5 AND row_version=?6 AND status='ACTIVE'`)
      .bind(body.status,body.effectiveDate,body.reason.trim(),now,id,body.baseVersion);
    const audit = env.DB.prepare(`INSERT INTO audit_events
      (id,actor_id,entity_type,entity_id,action,after_json,reason,occurred_at)
      SELECT ?1,'administrator','EMPLOYEE',?2,?3,?4,?5,?6
      WHERE EXISTS (SELECT 1 FROM employees WHERE id=?2 AND row_version=?7)`)
      .bind(crypto.randomUUID(),id,body.status,JSON.stringify(body),body.reason.trim(),now,body.baseVersion+1);
    const results = await env.DB.batch([result,audit]);
    if (!(results[0]?.meta?.changes ?? 0)) {
      const current = await env.DB.prepare("SELECT row_version,status FROM employees WHERE id=?1").bind(id).first<{row_version:number,status:string}>();
      return current ? json({error:"Version conflict or employee is not active.",currentVersion:current.row_version,status:current.status},409)
        : json({error:"Employee not found."},404);
    }
    return json({updated:true,id,status:body.status,rowVersion:body.baseVersion+1});
  }
  if (url.pathname === "/api/employees" && request.method === "POST") {
    let body: EmployeeCreate;
    try { body = await request.json() as EmployeeCreate; } catch { return json({error:"Invalid JSON"},400); }
    const errors = validateEmployee(body);
    if (errors.length) return json({error:"Validation failed",details:errors},400);
    const department = await env.DB.prepare("SELECT id FROM departments WHERE code=?1 AND is_active=1")
      .bind(body.departmentCode).first<{id:string}>();
    if (!department) return json({error:"Department is not configured"},409);
    const departmentVersion = await env.DB.prepare("SELECT row_version FROM departments WHERE id=?1")
      .bind(department.id).first<{row_version:number}>();
    if (!departmentVersion) return json({error:"Department not found."},404);
    const rosterResult = await env.DB.prepare("SELECT id,employee_order,row_version FROM employees WHERE department_id=?1 ORDER BY employee_order")
      .bind(department.id).all<{id:string;employee_order:number;row_version:number}>();
    const roster = rosterResult.results ?? [];
    if (body.employeeOrder > roster.length + 1) return json({error:"Employee order must be between 1 and the next available position."},400);
    if (roster.some((row,index)=>row.employee_order!==index+1))
      return json({error:"Department roster order is not contiguous. Repair roster ordering before adding an employee."},409);
    const departmentNextVersion = departmentVersion.row_version + 1;
    const now = new Date().toISOString();
    const affected = roster.filter(row=>row.employee_order>=body.employeeOrder);
    const statements:D1PreparedStatement[] = [
      env.DB.prepare("UPDATE departments SET row_version=row_version+1 WHERE id=?1 AND row_version=?2")
        .bind(department.id,departmentVersion.row_version),
      env.DB.prepare("UPDATE employees SET employee_order=-employee_order,row_version=row_version+1,updated_at=?1 WHERE department_id=?2 AND employee_order>=?3 AND EXISTS (SELECT 1 FROM departments WHERE id=?2 AND row_version=?4)")
        .bind(now,department.id,body.employeeOrder,departmentNextVersion),
      env.DB.prepare("UPDATE employees SET employee_order=-employee_order+1 WHERE department_id=?1 AND employee_order<0 AND EXISTS (SELECT 1 FROM departments WHERE id=?1 AND row_version=?2)")
        .bind(department.id,departmentNextVersion),
      env.DB.prepare(`INSERT INTO employees
        (id,sevarth_id,department_id,employee_order,full_name_mr,designation_code,employee_class,
         gender,mobile,date_of_birth,appointment_date,salary_effective_month,status,retirement_date,
         retirement_reason,row_version,created_at,updated_at)
        SELECT ?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,1,?16,?16
        WHERE EXISTS (SELECT 1 FROM departments WHERE id=?3 AND row_version=?17)`)
        .bind(body.id,body.sevarthId.trim(),department.id,body.employeeOrder,body.fullNameMr.trim(),
          body.designationCode,body.employeeClass,body.gender ?? null,body.mobile ?? null,
          body.dateOfBirth,body.appointmentDate,body.salaryEffectiveMonth,body.status ?? "ACTIVE",
          body.retirementDate ?? null,body.retirementReason ?? null,now,departmentNextVersion),
      env.DB.prepare(`INSERT INTO employee_department_history
        (id,employee_id,from_department_id,to_department_id,effective_date,transfer_reason,approved_by,approved_at)
        SELECT ?1,?2,?3,?3,?4,'Initial department assignment','administrator',?5
        WHERE EXISTS (SELECT 1 FROM employees WHERE id=?2)`)
        .bind(crypto.randomUUID(),body.id,department.id,body.appointmentDate,now),
      env.DB.prepare(`INSERT INTO audit_events
        (id,actor_id,entity_type,entity_id,action,after_json,occurred_at)
        SELECT ?1,'administrator','EMPLOYEE',?2,'CREATE',?3,?4
        WHERE EXISTS (SELECT 1 FROM employees WHERE id=?2)`)
        .bind(crypto.randomUUID(),body.id,JSON.stringify(body),now)
    ];
    for (const row of affected) {
      statements.push(env.DB.prepare(`INSERT INTO audit_events
        (id,actor_id,entity_type,entity_id,action,before_json,after_json,reason,occurred_at)
        SELECT ?1,'administrator','EMPLOYEE',?2,'ORDER_SHIFT',?3,?4,'Employee inserted before this employee',?5
        WHERE EXISTS (SELECT 1 FROM employees WHERE id=?2 AND row_version=?6)`)
        .bind(crypto.randomUUID(),row.id,JSON.stringify({employeeOrder:row.employee_order}),
          JSON.stringify({employeeOrder:row.employee_order+1}),now,row.row_version+1));
    }
    try {
      const results = await env.DB.batch(statements);
      if (!(results[0]?.meta?.changes ?? 0) || !(results[3]?.meta?.changes ?? 0))
        return json({error:"Department roster changed; reload and retry employee creation."},409);
      return json({created:true,id:body.id,employeeOrder:body.employeeOrder,
        departmentRowVersion:departmentNextVersion,shiftedEmployees:affected.length},201);
    } catch (error) {
      const message = String(error);
      if (/UNIQUE constraint failed: employees.sevarth_id/i.test(message)) return json({error:"Sevarth ID already exists."},409);
      if (/UNIQUE constraint failed/i.test(message)) return json({error:"Duplicate employee or ordering constraint."},409);
      return json({error:"Could not create employee."},500);
    }
  }
  return json({error:"Not found"},404);
 }
};
) END"));
        }
        if(kind==="pay"){
          statements.push(env.DB.prepare(`INSERT INTO employee_pay_history
            (id,employee_id,effective_from,pay_commission,basic_pay,grade_pay,pay_level,pay_scale,change_reason,approved_by,approved_at)
            VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,'administrator',?10)`)
            .bind(item.historyId,id,row.effectiveFrom,String(row.payCommission).toUpperCase(),row.basicPay,
              String(row.payCommission).toUpperCase()==="6TH_CPC"?row.gradePay:null,row.payLevel??null,String(row.payScale).trim(),String(row.reason).trim(),now));
        }else if(kind==="bank"){
          statements.push(env.DB.prepare(`INSERT INTO employee_bank_history
            (id,employee_id,effective_from,bank_name,branch_name,account_number_encrypted,ifsc,approved_by,approved_at)
            VALUES (?1,?2,?3,?4,?5,?6,?7,'administrator',?8)`)
            .bind(item.historyId,id,String(row.effectiveFrom),String(row.bankName).trim(),String(row.branchName).trim(),item.encrypted,String(row.ifsc).toUpperCase(),now));
        }else{
          statements.push(env.DB.prepare(`INSERT INTO employee_pension_history
            (id,employee_id,effective_from,pension_type,gpf_account_encrypted,dcps_account_encrypted,pran_encrypted,approved_by,approved_at)
            VALUES (?1,?2,?3,?4,?5,?6,?7,'administrator',?8)`)
            .bind(item.historyId,id,row.effectiveFrom,String(row.pensionType).toUpperCase(),item.gpf??null,item.dcps??null,item.pran??null,now));
        }
        statements.push(env.DB.prepare(`INSERT INTO audit_events
          (id,actor_id,entity_type,entity_id,action,after_json,reason,occurred_at)
          VALUES (?1,'administrator',?2,?3,'BULK_HISTORY_IMPORT',?4,?5,?6)`)
          .bind(crypto.randomUUID(),"EMPLOYEE_"+kind.toUpperCase(),id,JSON.stringify({historyId:item.historyId,effectiveFrom:row.effectiveFrom}),String(row.reason).trim(),now));
      }
      const results=await env.DB.batch(statements);
      let resultIndex=0;
      for(const item of prepared){
        const changes=results[resultIndex]?.meta?.changes??0;
        if(changes!==1) return json({error:"Concurrent update detected. Reload and verify database before retrying."},409);
        resultIndex+=1+(item.prior?1:0)+2;
      }
      return json({created:true,kind,imported:prepared.length,employees:prepared.map(x=>({sevarthId:x.employee.sevarthId,employeeName:x.employee.fullNameMr,rowVersion:x.employee.rowVersion+1}))},201);
    }catch(error){
      const detail=error instanceof Error?error.message:"Unknown import commit error";
      return json({error:"Bulk import failed; database transaction was not accepted.",detail:detail.slice(0,180)},409);
    }
  }
  const profileMatch = url.pathname.match(/^\/api\/employees\/([A-Za-z0-9-]+)\/profile$/);
  const historyMatch = url.pathname.match(/^\/api\/employees\/([A-Za-z0-9-]+)\/history\/(pay|bank|pension)$/);
  if (profileMatch && request.method === "GET") {
    const id = profileMatch[1];
    const employee = await env.DB.prepare(`SELECT e.id,e.sevarth_id,e.employee_order,e.full_name_mr,
      e.designation_code,e.employee_class,e.gender,e.mobile,e.date_of_birth,e.appointment_date,
      e.salary_effective_month,e.status,e.retirement_date,e.retirement_reason,e.row_version,
      d.code AS department_code FROM employees e JOIN departments d ON d.id=e.department_id WHERE e.id=?1`)
      .bind(id).first();
    if (!employee) return json({error:"Employee not found."},404);
    const [pay,bank,pension,departmentHistory] = await Promise.all([
      env.DB.prepare("SELECT id,effective_from,effective_to,pay_commission,basic_pay,grade_pay,pay_level,pay_scale,change_reason,approved_by,approved_at FROM employee_pay_history WHERE employee_id=?1 ORDER BY effective_from DESC").bind(id).all(),
      env.DB.prepare("SELECT id,effective_from,effective_to,bank_name,branch_name,ifsc,approved_by,approved_at,1 AS account_on_file FROM employee_bank_history WHERE employee_id=?1 ORDER BY effective_from DESC").bind(id).all(),
      env.DB.prepare("SELECT id,effective_from,effective_to,pension_type,CASE WHEN gpf_account_encrypted IS NULL THEN 0 ELSE 1 END AS has_gpf_account,CASE WHEN dcps_account_encrypted IS NULL THEN 0 ELSE 1 END AS has_dcps_account,CASE WHEN pran_encrypted IS NULL THEN 0 ELSE 1 END AS has_pran,approved_by,approved_at FROM employee_pension_history WHERE employee_id=?1 ORDER BY effective_from DESC").bind(id).all(),
      env.DB.prepare(`SELECT h.id,h.effective_date,h.transfer_reason,h.approved_by,h.approved_at,
        s.code AS from_department_code,s.name_mr AS from_department_name,
        t.code AS to_department_code,t.name_mr AS to_department_name
        FROM employee_department_history h
        JOIN departments s ON s.id=h.from_department_id JOIN departments t ON t.id=h.to_department_id
        WHERE h.employee_id=?1 ORDER BY h.effective_date DESC`).bind(id).all()
    ]);
    return json({employee,payHistory:pay.results ?? [],bankHistory:bank.results ?? [],pensionHistory:pension.results ?? [],departmentHistory:departmentHistory.results ?? []});
  }
  if (historyMatch && request.method === "POST") {
    const id = historyMatch[1], kind = historyMatch[2];
    let body: any;
    try { body = await request.json(); } catch { return json({error:"Invalid JSON"},400); }
    if (!body || typeof body !== "object" || Array.isArray(body) ||
        !Number.isSafeInteger(body.baseVersion) || body.baseVersion < 1 ||
        !validDate(body.effectiveFrom) || typeof body.reason !== "string" || body.reason.trim().length < 3) {
      return json({error:"baseVersion, effectiveFrom and a reason are required."},400);
    }
    const employee = await env.DB.prepare("SELECT row_version,status FROM employees WHERE id=?1").bind(id).first<{row_version:number,status:string}>();
    if (!employee) return json({error:"Employee not found."},404);
    if (employee.status !== "ACTIVE") return json({error:"History cannot be changed for an inactive employee."},409);
    if (employee.row_version !== body.baseVersion) return json({error:"Version conflict.",currentVersion:employee.row_version},409);
    const latest = await env.DB.prepare(`SELECT effective_from FROM employee_${kind}_history WHERE employee_id=?1 ORDER BY effective_from DESC LIMIT 1`).bind(id).first<{effective_from:string}>();
    if (latest && body.effectiveFrom <= latest.effective_from) return json({error:"New history must start after the latest effective date. Past history is immutable."},409);
    const prior = latest?.effective_from ?? null;
    const endDate = prior ? new Date(Date.parse(body.effectiveFrom + "T00:00:00Z") - 86400000).toISOString().slice(0,10) : null;
    const now = new Date().toISOString(), historyId = crypto.randomUUID();
    let insert: D1PreparedStatement;
    if (kind === "pay") {
      if (!["6TH_CPC","7TH_CPC"].includes(body.payCommission) || !Number.isSafeInteger(body.basicPay) || body.basicPay < 0 ||
          (body.payCommission === "6TH_CPC" && (!Number.isSafeInteger(body.gradePay) || body.gradePay < 0)) ||
          (body.payCommission === "7TH_CPC" && body.gradePay != null && body.gradePay !== 0) ||
          (body.payCommission === "7TH_CPC" && (typeof body.payLevel !== "string" || !body.payLevel.trim())) ||
          typeof body.payScale !== "string") return json({error:"Invalid pay history fields for selected pay commission."},400);
      insert = env.DB.prepare(`INSERT INTO employee_pay_history
        (id,employee_id,effective_from,pay_commission,basic_pay,grade_pay,pay_level,pay_scale,change_reason,approved_by,approved_at)
        SELECT ?1,?2,?3,?4,?5,?6,?7,?8,?9,'administrator',?10 WHERE EXISTS (SELECT 1 FROM employees WHERE id=?2 AND row_version=?11 AND status='ACTIVE')`)
        .bind(historyId,id,body.effectiveFrom,body.payCommission,body.basicPay,body.payCommission==="6TH_CPC"?body.gradePay:null,
          body.payLevel ?? null,body.payScale,body.reason.trim(),now,body.baseVersion+1);
    } else if (kind === "bank") {
      if (typeof body.bankName !== "string" || !body.bankName.trim() || typeof body.branchName !== "string" ||
          typeof body.accountNumber !== "string" || !/^[0-9]{6,24}$/.test(body.accountNumber.trim()) ||
          typeof body.ifsc !== "string" || !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(body.ifsc))
        return json({error:"Bank name, branch, 6–24 digit account number and valid IFSC are required."},400);
      if (!env.DATA_ENCRYPTION_KEYS && !env.DATA_ENCRYPTION_KEY) return json({error:"Sensitive-data encryption is not configured."},503);
      let encryptedAccount: string;
      try { encryptedAccount = env.DATA_ENCRYPTION_KEYS ? await encryptSensitiveValueWithKeyring(body.accountNumber,env.DATA_ENCRYPTION_KEYS) : await encryptSensitiveValue(body.accountNumber,env.DATA_ENCRYPTION_KEY!); }
      catch { return json({error:"Sensitive-data encryption failed; no data was saved."},503); }
      insert = env.DB.prepare(`INSERT INTO employee_bank_history
        (id,employee_id,effective_from,bank_name,branch_name,account_number_encrypted,ifsc,approved_by,approved_at)
        SELECT ?1,?2,?3,?4,?5,?6,?7,'administrator',?8 WHERE EXISTS (SELECT 1 FROM employees WHERE id=?2 AND row_version=?9 AND status='ACTIVE')`)
        .bind(historyId,id,body.effectiveFrom,body.bankName.trim(),body.branchName.trim(),encryptedAccount,body.ifsc,now,body.baseVersion+1);
    } else {
      if (!["GPF","DCPS","NPS","NOT_APPLICABLE"].includes(body.pensionType) ||
          (body.pensionType==="GPF" && (typeof body.gpfAccount!=="string" || !body.gpfAccount.trim())) ||
          (body.pensionType==="DCPS" && (typeof body.dcpsAccount!=="string" || !body.dcpsAccount.trim())) ||
          (body.pensionType==="NPS" && (typeof body.pran!=="string" || !body.pran.trim())))
        return json({error:"Pension type and its corresponding account value are required."},400);
      if (!env.DATA_ENCRYPTION_KEYS && !env.DATA_ENCRYPTION_KEY) return json({error:"Sensitive-data encryption is not configured."},503);
      let gpfEncrypted:string|null=null,dcpsEncrypted:string|null=null,pranEncrypted:string|null=null;
      try {
        if(body.gpfAccount) gpfEncrypted=env.DATA_ENCRYPTION_KEYS ? await encryptSensitiveValueWithKeyring(body.gpfAccount,env.DATA_ENCRYPTION_KEYS) : await encryptSensitiveValue(body.gpfAccount,env.DATA_ENCRYPTION_KEY!);
        if(body.dcpsAccount) dcpsEncrypted=env.DATA_ENCRYPTION_KEYS ? await encryptSensitiveValueWithKeyring(body.dcpsAccount,env.DATA_ENCRYPTION_KEYS) : await encryptSensitiveValue(body.dcpsAccount,env.DATA_ENCRYPTION_KEY!);
        if(body.pran) pranEncrypted=env.DATA_ENCRYPTION_KEYS ? await encryptSensitiveValueWithKeyring(body.pran,env.DATA_ENCRYPTION_KEYS) : await encryptSensitiveValue(body.pran,env.DATA_ENCRYPTION_KEY!);
      } catch { return json({error:"Sensitive-data encryption failed; no data was saved."},503); }
      insert = env.DB.prepare(`INSERT INTO employee_pension_history
        (id,employee_id,effective_from,pension_type,gpf_account_encrypted,dcps_account_encrypted,pran_encrypted,approved_by,approved_at)
        SELECT ?1,?2,?3,?4,?5,?6,?7,'administrator',?8 WHERE EXISTS (SELECT 1 FROM employees WHERE id=?2 AND row_version=?9 AND status='ACTIVE')`)
        .bind(historyId,id,body.effectiveFrom,body.pensionType,gpfEncrypted,dcpsEncrypted,pranEncrypted,now,body.baseVersion+1);
    }
    const table = `employee_${kind}_history`;
    const bump = env.DB.prepare("UPDATE employees SET row_version=row_version+1,updated_at=?1 WHERE id=?2 AND row_version=?3 AND status='ACTIVE'")
      .bind(now,id,body.baseVersion);
    const audit = env.DB.prepare(`INSERT INTO audit_events
      (id,actor_id,entity_type,entity_id,action,after_json,reason,occurred_at)
      SELECT ?1,'administrator','EMPLOYEE_${kind.toUpperCase()}',?2,'HISTORY_ADD',?3,?4,?5
      WHERE EXISTS (SELECT 1 FROM employees WHERE id=?2 AND row_version=?6)`)
      .bind(crypto.randomUUID(),id,JSON.stringify({historyId,effectiveFrom:body.effectiveFrom}),body.reason.trim(),now,body.baseVersion+1);
    const guardedPriorUpdate = prior ? env.DB.prepare(`UPDATE ${table} SET effective_to=?1 WHERE employee_id=?2 AND effective_from=?3 AND effective_to IS NULL
      AND EXISTS (SELECT 1 FROM employees WHERE id=?2 AND row_version=?4)`).bind(endDate,id,prior,body.baseVersion+1) : null;
    try {
      const results = await env.DB.batch([bump,...(guardedPriorUpdate?[guardedPriorUpdate]:[]),insert,audit]);
      if (!(results[0]?.meta?.changes ?? 0)) return json({error:"Version conflict; reload employee profile and retry."},409);
      return json({created:true,historyId,kind,rowVersion:body.baseVersion+1},201);
    } catch {
      return json({error:"History write failed; no changes were accepted. Check duplicate effective dates and retry with a fresh profile version."},409);
    }
  }
  const transferMatch = url.pathname.match(/^\/api\/employees\/([A-Za-z0-9-]+)\/department-transfer$/);
  if (transferMatch && request.method === "POST") {
    const id = transferMatch[1];
    let body: {baseVersion:number;sourceDepartmentCode:"PRIMARY"|"SECONDARY";targetDepartmentCode:"PRIMARY"|"SECONDARY";sourceDepartmentVersion:number;targetDepartmentVersion:number;targetEmployeeOrder:number;effectiveDate:string;reason:string};
    try { body = await request.json() as typeof body; } catch { return json({error:"Invalid JSON"},400); }
    if (!body || !Number.isSafeInteger(body.baseVersion) || body.baseVersion<1 ||
        !["PRIMARY","SECONDARY"].includes(body.sourceDepartmentCode) ||
        !["PRIMARY","SECONDARY"].includes(body.targetDepartmentCode) ||
        body.sourceDepartmentCode===body.targetDepartmentCode ||
        !Number.isSafeInteger(body.sourceDepartmentVersion) || body.sourceDepartmentVersion<1 ||
        !Number.isSafeInteger(body.targetDepartmentVersion) || body.targetDepartmentVersion<1 ||
        !Number.isSafeInteger(body.targetEmployeeOrder) || body.targetEmployeeOrder<1 ||
        !validDate(body.effectiveDate) || typeof body.reason!=="string" || body.reason.trim().length<3) {
      return json({error:"Valid employee/department versions, different departments, target order, effective date and reason are required."},400);
    }
    const employee = await env.DB.prepare("SELECT id,department_id,employee_order,row_version,status FROM employees WHERE id=?1").bind(id)
      .first<{id:string;department_id:string;employee_order:number;row_version:number;status:string}>();
    if (!employee) return json({error:"Employee not found."},404);
    if (employee.status!=="ACTIVE") return json({error:"Only active employees can be transferred."},409);
    if (employee.row_version!==body.baseVersion) return json({error:"Employee version conflict.",currentVersion:employee.row_version},409);
    const depts = await env.DB.prepare("SELECT id,code,row_version FROM departments WHERE code IN (?1,?2) AND is_active=1")
      .bind(body.sourceDepartmentCode,body.targetDepartmentCode).all<{id:string;code:string;row_version:number}>();
    const source=depts.results?.find(d=>d.code===body.sourceDepartmentCode), target=depts.results?.find(d=>d.code===body.targetDepartmentCode);
    if (!source || !target || employee.department_id!==source.id) return json({error:"Source department does not match the employee's current department."},409);
    if(source.row_version!==body.sourceDepartmentVersion || target.row_version!==body.targetDepartmentVersion)
      return json({error:"Department roster version conflict.",sourceVersion:source.row_version,targetVersion:target.row_version},409);
    const [sourceRoster,targetRoster]=await Promise.all([
      env.DB.prepare("SELECT id,employee_order FROM employees WHERE department_id=?1 ORDER BY employee_order").bind(source.id).all<{id:string;employee_order:number}>(),
      env.DB.prepare("SELECT id,employee_order FROM employees WHERE department_id=?1 ORDER BY employee_order").bind(target.id).all<{id:string;employee_order:number}>()
    ]);
    const sourceRows=sourceRoster.results??[], targetRows=targetRoster.results??[];
    if(body.targetEmployeeOrder>targetRows.length+1) return json({error:"Target employee order is outside the allowed range."},400);
    const maxOrder=Math.max(0,...sourceRows.map(x=>x.employee_order),...targetRows.map(x=>x.employee_order));
    const offset=maxOrder+sourceRows.length+targetRows.length+10;
    if(!Number.isSafeInteger(offset*2)) return json({error:"Roster order is outside the supported range."},409);
    const now=new Date().toISOString(), nextSource=source.row_version+1,nextTarget=target.row_version+1;
    const statements:D1PreparedStatement[]=[
      env.DB.prepare(`UPDATE departments SET row_version=row_version+1
        WHERE id IN (?1,?2) AND (
          (id=?1 AND row_version=?3) OR (id=?2 AND row_version=?4)
        ) AND (SELECT COUNT(*) FROM departments WHERE id IN (?1,?2) AND
          ((id=?1 AND row_version=?3) OR (id=?2 AND row_version=?4)))=2`)
        .bind(source.id,target.id,body.sourceDepartmentVersion,body.targetDepartmentVersion),
      env.DB.prepare("UPDATE employees SET employee_order=employee_order+?1 WHERE department_id=?2 AND EXISTS (SELECT 1 FROM departments WHERE id=?2 AND row_version=?3) AND EXISTS (SELECT 1 FROM departments WHERE id=?4 AND row_version=?5)")
        .bind(offset,source.id,nextSource,target.id,nextTarget),
      env.DB.prepare("UPDATE employees SET employee_order=employee_order+?1 WHERE department_id=?2 AND EXISTS (SELECT 1 FROM departments WHERE id=?3 AND row_version=?4) AND EXISTS (SELECT 1 FROM departments WHERE id=?5 AND row_version=?6)")
        .bind(offset,target.id,source.id,nextSource,target.id,nextTarget)
    ];
    const remainingSource=sourceRows.filter(x=>x.id!==id);
    remainingSource.forEach((row,index)=>statements.push(
      env.DB.prepare("UPDATE employees SET employee_order=?1 WHERE id=?2 AND department_id=?3 AND employee_order>?4").bind(index+1,row.id,source.id,maxOrder)
    ));
    statements.push(env.DB.prepare("UPDATE employees SET department_id=?1,employee_order=?2,row_version=row_version+1,updated_at=?3 WHERE id=?4 AND department_id=?5 AND row_version=?6 AND status='ACTIVE'")
      .bind(target.id,offset*2,now,id,source.id,body.baseVersion));
    const targetFinal=[...targetRows.map(x=>x.id)];
    targetFinal.splice(body.targetEmployeeOrder-1,0,id);
    targetFinal.forEach((employeeId,index)=>{
      if(employeeId!==id) statements.push(env.DB.prepare("UPDATE employees SET employee_order=?1 WHERE id=?2 AND department_id=?3 AND employee_order>?4")
        .bind(index+1,employeeId,target.id,maxOrder));
    });
    statements.push(env.DB.prepare("UPDATE employees SET employee_order=?1 WHERE id=?2 AND department_id=?3 AND employee_order=?4")
      .bind(body.targetEmployeeOrder,id,target.id,offset*2));
    const historyId=crypto.randomUUID();
    statements.push(env.DB.prepare(`INSERT INTO employee_department_history
      (id,employee_id,from_department_id,to_department_id,effective_date,transfer_reason,approved_by,approved_at)
      SELECT ?1,?2,?3,?4,?5,?6,'administrator',?7
      WHERE EXISTS (SELECT 1 FROM employees WHERE id=?2 AND department_id=?4 AND row_version=?8)`)
      .bind(historyId,id,source.id,target.id,body.effectiveDate,body.reason.trim(),now,body.baseVersion+1));
    statements.push(env.DB.prepare(`INSERT INTO audit_events
      (id,actor_id,entity_type,entity_id,action,before_json,after_json,reason,occurred_at)
      SELECT ?1,'administrator','EMPLOYEE',?2,'DEPARTMENT_TRANSFER',?3,?4,?5,?6
      WHERE EXISTS (SELECT 1 FROM employees WHERE id=?2 AND department_id=?7 AND row_version=?8)`)
      .bind(crypto.randomUUID(),id,JSON.stringify({departmentCode:body.sourceDepartmentCode,employeeOrder:employee.employee_order}),
        JSON.stringify({departmentCode:body.targetDepartmentCode,employeeOrder:body.targetEmployeeOrder,effectiveDate:body.effectiveDate}),
        body.reason.trim(),now,target.id,body.baseVersion+1));
    try {
      const results=await env.DB.batch(statements);
      if(!(results[0]?.meta?.changes??0) || !(results[1]?.meta?.changes??0) || !(results[3+remainingSource.length]?.meta?.changes??0))
        return json({error:"Transfer version conflict; reload both department rosters and employee profile."},409);
      return json({transferred:true,id,from:body.sourceDepartmentCode,to:body.targetDepartmentCode,
        employeeRowVersion:body.baseVersion+1,sourceDepartmentVersion:nextSource,targetDepartmentVersion:nextTarget,historyId});
    } catch {
      return json({error:"Department transfer failed; no changes were accepted. Check effective date and reload both rosters."},409);
    }
  }
  const reorderMatch = url.pathname.match(/^\/api\/departments\/(PRIMARY|SECONDARY)\/employees\/reorder$/);
  if (reorderMatch && request.method === "POST") {
    let body: {baseVersion:number; employeeIds:string[]};
    try { body = await request.json() as typeof body; } catch { return json({error:"Invalid JSON"},400); }
    if (!body || !Number.isSafeInteger(body.baseVersion) || body.baseVersion < 1 ||
        !Array.isArray(body.employeeIds) || body.employeeIds.some((id) => typeof id !== "string" || !id.trim()) ||
        new Set(body.employeeIds).size !== body.employeeIds.length) {
      return json({error:"baseVersion and a unique ordered employeeIds array are required."},400);
    }
    const departmentCode = reorderMatch[1];
    const department = await env.DB.prepare("SELECT id,row_version FROM departments WHERE code=?1 AND is_active=1")
      .bind(departmentCode).first<{id:string;row_version:number}>();
    if (!department) return json({error:"Department not found."},404);
    if (department.row_version !== body.baseVersion) return json({error:"Department roster version conflict.",currentVersion:department.row_version},409);
    const roster = await env.DB.prepare("SELECT id FROM employees WHERE department_id=?1 ORDER BY employee_order").bind(department.id).all<{id:string}>();
    const currentIds = (roster.results ?? []).map((row) => row.id);
    if (currentIds.length !== body.employeeIds.length || currentIds.some((id) => !body.employeeIds.includes(id))) {
      return json({error:"The submitted order must contain every employee in this department exactly once. Reload the roster."},409);
    }
    const nextVersion = body.baseVersion + 1;
    const statements: D1PreparedStatement[] = [
      env.DB.prepare("UPDATE departments SET row_version=row_version+1 WHERE id=?1 AND row_version=?2 AND is_active=1")
        .bind(department.id,body.baseVersion),
      env.DB.prepare("UPDATE employees SET employee_order=-employee_order WHERE department_id=?1 AND EXISTS (SELECT 1 FROM departments WHERE id=?1 AND row_version=?2)")
        .bind(department.id,nextVersion)
    ];
    body.employeeIds.forEach((employeeId,index) => {
      statements.push(env.DB.prepare("UPDATE employees SET employee_order=?1 WHERE id=?2 AND department_id=?3 AND EXISTS (SELECT 1 FROM departments WHERE id=?3 AND row_version=?4)")
        .bind(index+1,employeeId,department.id,nextVersion));
    });
    const now = new Date().toISOString();
    statements.push(env.DB.prepare(`INSERT INTO audit_events
      (id,actor_id,entity_type,entity_id,action,after_json,reason,occurred_at)
      SELECT ?1,'administrator','DEPARTMENT',?2,'EMPLOYEE_REORDER',?3,'Administrator-approved roster reorder',?4
      WHERE EXISTS (SELECT 1 FROM departments WHERE id=?2 AND row_version=?5)`)
      .bind(crypto.randomUUID(),department.id,JSON.stringify({employeeIds:body.employeeIds}),now,nextVersion));
    try {
      const results = await env.DB.batch(statements);
      if (!(results[0]?.meta?.changes ?? 0)) return json({error:"Department roster version conflict; reload and retry."},409);
      return json({updated:true,department:departmentCode,rowVersion:nextVersion,count:body.employeeIds.length});
    } catch {
      return json({error:"Roster reorder failed; no changes were accepted. Reload the department roster and retry."},409);
    }
  }
  const employeeMatch = url.pathname.match(/^\/api\/employees\/([A-Za-z0-9-]+)$/);
  const lifecycleMatch = url.pathname.match(/^\/api\/employees\/([A-Za-z0-9-]+)\/lifecycle$/);
  if (employeeMatch && request.method === "PUT") {
    const id = employeeMatch[1];
    let body: EmployeeUpdate;
    try { body = await request.json() as EmployeeUpdate; } catch { return json({error:"Invalid JSON"},400); }
    const errors = validateEmployee(body, true);
    if (errors.length) return json({error:"Validation failed",details:errors},400);
    const department = await env.DB.prepare("SELECT id FROM departments WHERE code=?1 AND is_active=1")
      .bind(body.departmentCode).first<{id:string}>();
    if (!department) return json({error:"Department is not configured"},409);
    const currentEmployee = await env.DB.prepare("SELECT department_id,employee_order FROM employees WHERE id=?1 AND status='ACTIVE'")
      .bind(id).first<{department_id:string;employee_order:number}>();
    if (!currentEmployee) return json({error:"Employee not found or inactive."},404);
    if (currentEmployee.department_id !== department.id || currentEmployee.employee_order !== body.employeeOrder) {
      return json({error:"Department transfer and employee reordering must use their dedicated controlled workflows."},409);
    }
    const now = new Date().toISOString();
    const updated = env.DB.prepare(`UPDATE employees SET
      sevarth_id=?1,department_id=?2,employee_order=?3,full_name_mr=?4,designation_code=?5,
      employee_class=?6,gender=?7,mobile=?8,date_of_birth=?9,appointment_date=?10,
      salary_effective_month=?11,row_version=row_version+1,updated_at=?12
      WHERE id=?13 AND row_version=?14 AND status='ACTIVE'`)
      .bind(body.sevarthId.trim(),department.id,body.employeeOrder,body.fullNameMr.trim(),
        body.designationCode,body.employeeClass,body.gender ?? null,body.mobile ?? null,
        body.dateOfBirth,body.appointmentDate,body.salaryEffectiveMonth,now,id,body.baseVersion);
    const audit = env.DB.prepare(`INSERT INTO audit_events
      (id,actor_id,entity_type,entity_id,action,after_json,reason,occurred_at)
      SELECT ?1,'administrator','EMPLOYEE',?2,'UPDATE',?3,'Administrator-approved master update',?4
      WHERE EXISTS (SELECT 1 FROM employees WHERE id=?2 AND row_version=?5)`)
      .bind(crypto.randomUUID(),id,JSON.stringify(body),now,body.baseVersion+1);
    const results = await env.DB.batch([updated,audit]);
    if (!(results[0]?.meta?.changes ?? 0)) {
      const current = await env.DB.prepare("SELECT row_version,status FROM employees WHERE id=?1").bind(id).first<{row_version:number,status:string}>();
      return current ? json({error:"Version conflict or employee is not active.",currentVersion:current.row_version,status:current.status},409)
        : json({error:"Employee not found."},404);
    }
    return json({updated:true,id,rowVersion:body.baseVersion+1});
  }
  if (lifecycleMatch && request.method === "POST") {
    const id = lifecycleMatch[1];
    let body: {baseVersion:number;status:"RETIRED"|"RELEASED";effectiveDate:string;reason:string};
    try { body = await request.json() as typeof body; } catch { return json({error:"Invalid JSON"},400); }
    if (!Number.isSafeInteger(body.baseVersion) || body.baseVersion < 1 ||
        !["RETIRED","RELEASED"].includes(body.status) || !validDate(body.effectiveDate) ||
        typeof body.reason !== "string" || body.reason.trim().length < 3) {
      return json({error:"Valid baseVersion, status, effectiveDate and reason are required."},400);
    }
    const now = new Date().toISOString();
    const result = env.DB.prepare(`UPDATE employees SET status=?1,retirement_date=?2,
      retirement_reason=?3,row_version=row_version+1,updated_at=?4
      WHERE id=?5 AND row_version=?6 AND status='ACTIVE'`)
      .bind(body.status,body.effectiveDate,body.reason.trim(),now,id,body.baseVersion);
    const audit = env.DB.prepare(`INSERT INTO audit_events
      (id,actor_id,entity_type,entity_id,action,after_json,reason,occurred_at)
      SELECT ?1,'administrator','EMPLOYEE',?2,?3,?4,?5,?6
      WHERE EXISTS (SELECT 1 FROM employees WHERE id=?2 AND row_version=?7)`)
      .bind(crypto.randomUUID(),id,body.status,JSON.stringify(body),body.reason.trim(),now,body.baseVersion+1);
    const results = await env.DB.batch([result,audit]);
    if (!(results[0]?.meta?.changes ?? 0)) {
      const current = await env.DB.prepare("SELECT row_version,status FROM employees WHERE id=?1").bind(id).first<{row_version:number,status:string}>();
      return current ? json({error:"Version conflict or employee is not active.",currentVersion:current.row_version,status:current.status},409)
        : json({error:"Employee not found."},404);
    }
    return json({updated:true,id,status:body.status,rowVersion:body.baseVersion+1});
  }
  if (url.pathname === "/api/employees" && request.method === "POST") {
    let body: EmployeeCreate;
    try { body = await request.json() as EmployeeCreate; } catch { return json({error:"Invalid JSON"},400); }
    const errors = validateEmployee(body);
    if (errors.length) return json({error:"Validation failed",details:errors},400);
    const department = await env.DB.prepare("SELECT id FROM departments WHERE code=?1 AND is_active=1")
      .bind(body.departmentCode).first<{id:string}>();
    if (!department) return json({error:"Department is not configured"},409);
    const departmentVersion = await env.DB.prepare("SELECT row_version FROM departments WHERE id=?1")
      .bind(department.id).first<{row_version:number}>();
    if (!departmentVersion) return json({error:"Department not found."},404);
    const rosterResult = await env.DB.prepare("SELECT id,employee_order,row_version FROM employees WHERE department_id=?1 ORDER BY employee_order")
      .bind(department.id).all<{id:string;employee_order:number;row_version:number}>();
    const roster = rosterResult.results ?? [];
    if (body.employeeOrder > roster.length + 1) return json({error:"Employee order must be between 1 and the next available position."},400);
    if (roster.some((row,index)=>row.employee_order!==index+1))
      return json({error:"Department roster order is not contiguous. Repair roster ordering before adding an employee."},409);
    const departmentNextVersion = departmentVersion.row_version + 1;
    const now = new Date().toISOString();
    const affected = roster.filter(row=>row.employee_order>=body.employeeOrder);
    const statements:D1PreparedStatement[] = [
      env.DB.prepare("UPDATE departments SET row_version=row_version+1 WHERE id=?1 AND row_version=?2")
        .bind(department.id,departmentVersion.row_version),
      env.DB.prepare("UPDATE employees SET employee_order=-employee_order,row_version=row_version+1,updated_at=?1 WHERE department_id=?2 AND employee_order>=?3 AND EXISTS (SELECT 1 FROM departments WHERE id=?2 AND row_version=?4)")
        .bind(now,department.id,body.employeeOrder,departmentNextVersion),
      env.DB.prepare("UPDATE employees SET employee_order=-employee_order+1 WHERE department_id=?1 AND employee_order<0 AND EXISTS (SELECT 1 FROM departments WHERE id=?1 AND row_version=?2)")
        .bind(department.id,departmentNextVersion),
      env.DB.prepare(`INSERT INTO employees
        (id,sevarth_id,department_id,employee_order,full_name_mr,designation_code,employee_class,
         gender,mobile,date_of_birth,appointment_date,salary_effective_month,status,retirement_date,
         retirement_reason,row_version,created_at,updated_at)
        SELECT ?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,1,?16,?16
        WHERE EXISTS (SELECT 1 FROM departments WHERE id=?3 AND row_version=?17)`)
        .bind(body.id,body.sevarthId.trim(),department.id,body.employeeOrder,body.fullNameMr.trim(),
          body.designationCode,body.employeeClass,body.gender ?? null,body.mobile ?? null,
          body.dateOfBirth,body.appointmentDate,body.salaryEffectiveMonth,body.status ?? "ACTIVE",
          body.retirementDate ?? null,body.retirementReason ?? null,now,departmentNextVersion),
      env.DB.prepare(`INSERT INTO employee_department_history
        (id,employee_id,from_department_id,to_department_id,effective_date,transfer_reason,approved_by,approved_at)
        SELECT ?1,?2,?3,?3,?4,'Initial department assignment','administrator',?5
        WHERE EXISTS (SELECT 1 FROM employees WHERE id=?2)`)
        .bind(crypto.randomUUID(),body.id,department.id,body.appointmentDate,now),
      env.DB.prepare(`INSERT INTO audit_events
        (id,actor_id,entity_type,entity_id,action,after_json,occurred_at)
        SELECT ?1,'administrator','EMPLOYEE',?2,'CREATE',?3,?4
        WHERE EXISTS (SELECT 1 FROM employees WHERE id=?2)`)
        .bind(crypto.randomUUID(),body.id,JSON.stringify(body),now)
    ];
    for (const row of affected) {
      statements.push(env.DB.prepare(`INSERT INTO audit_events
        (id,actor_id,entity_type,entity_id,action,before_json,after_json,reason,occurred_at)
        SELECT ?1,'administrator','EMPLOYEE',?2,'ORDER_SHIFT',?3,?4,'Employee inserted before this employee',?5
        WHERE EXISTS (SELECT 1 FROM employees WHERE id=?2 AND row_version=?6)`)
        .bind(crypto.randomUUID(),row.id,JSON.stringify({employeeOrder:row.employee_order}),
          JSON.stringify({employeeOrder:row.employee_order+1}),now,row.row_version+1));
    }
    try {
      const results = await env.DB.batch(statements);
      if (!(results[0]?.meta?.changes ?? 0) || !(results[3]?.meta?.changes ?? 0))
        return json({error:"Department roster changed; reload and retry employee creation."},409);
      return json({created:true,id:body.id,employeeOrder:body.employeeOrder,
        departmentRowVersion:departmentNextVersion,shiftedEmployees:affected.length},201);
    } catch (error) {
      const message = String(error);
      if (/UNIQUE constraint failed: employees.sevarth_id/i.test(message)) return json({error:"Sevarth ID already exists."},409);
      if (/UNIQUE constraint failed/i.test(message)) return json({error:"Duplicate employee or ordering constraint."},409);
      return json({error:"Could not create employee."},500);
    }
  }
  return json({error:"Not found"},404);
 }
};
