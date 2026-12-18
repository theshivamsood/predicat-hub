import express from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { fileURLToPath } from 'node:url';
import { openDb } from './db.js';
import { Problem,id,fail } from './shared.js';
import { authFeature,tenantMiddleware,ownerOnly } from './features/auth.js';
import { ownerRoutes,workspaceRoutes } from './features/workspaces.js';
import { jobRoutes } from './features/jobs.js';
import { estimateRoutes } from './features/estimates.js';
import { generationRoutes } from './features/generation.js';
import { creativeRoutes } from './features/creative.js';
import { feedbackRoutes } from './features/feedback.js';
import { profitabilityRoutes } from './features/profitability.js';
import { operationsRoutes } from './features/operations.js';
import { studioRoutes } from './features/studio.js';
import { schedulingRoutes } from './features/scheduling.js';
import { policyRoutes,ownerPolicyRoutes } from './features/policy.js';
import { accountRoutes } from './features/accounts.js';
import { planningRoutes } from './features/planning.js';
import { deliveryRoutes } from './features/delivery.js';
import { qaPolicyRoutes } from './features/qa-policy.js';
import { permissionMiddleware,permissionRoutes } from './features/permissions.js';
import { catalogRoutes } from './features/catalog.js';
import { invitationsRoutes } from './features/invitations.js';
import { parseRoute } from '../public/routes.js';

export function loadConfig(env=process.env){
 const production=env.NODE_ENV==='production',demo=env.HUB_DEMO==='1'||!production&&!env.OIDC_ISSUER;
 const port=Number(env.PORT||8080),publicUrl=(env.PUBLIC_URL||'http://localhost:'+port).replace(/\/$/,'');
 if(production&&(demo||!env.OIDC_ISSUER||!env.OIDC_CLIENT_ID||!publicUrl.startsWith('https://')||!env.OIDC_ISSUER.startsWith('https://')))throw Error('Production requires HTTPS PUBLIC_URL, OIDC_ISSUER and OIDC_CLIENT_ID; demo authentication is disabled.');
 return {port,production,demo,publicUrl,oidcIssuer:env.OIDC_ISSUER,oidcClientId:env.OIDC_CLIENT_ID,oidcClientSecret:env.OIDC_CLIENT_SECRET,qaBrowserPath:env.QA_BROWSER_PATH||null,trustProxy:env.TRUST_PROXY?Number(env.TRUST_PROXY):false};
}
export function createApp({db=openDb(),config=loadConfig()}={}){
 const app=express();app.disable('x-powered-by');
 if(config.trustProxy)app.set('trust proxy',config.trustProxy);
 app.use((req,res,next)=>{req.requestId=id();res.set('X-Request-ID',req.requestId);next()});
 app.use(helmet({contentSecurityPolicy:{directives:{defaultSrc:["'self'"],scriptSrc:["'self'"],styleSrc:["'self'","'unsafe-inline'"],imgSrc:["'self'","data:","blob:"],fontSrc:["'self'","data:"],frameSrc:["'self'","blob:"],connectSrc:["'self'"],objectSrc:["'none'"],frameAncestors:["'none'"],upgradeInsecureRequests:config.production?[]:null}},strictTransportSecurity:config.production?undefined:false,crossOriginEmbedderPolicy:false}));
 app.get('/health/live',(req,res)=>res.json({status:'ok'}));
 app.get('/health/ready',(req,res)=>{db.prepare('SELECT 1').get();res.json({status:'ready'})});
 app.use(cookieParser());
 app.use(express.json({limit:'1mb'}));
 app.use((req,res,next)=>{
  if(config.production&&!req.secure)return fail(400,'security.https','HTTPS is required.');
  if(!['GET','HEAD','OPTIONS'].includes(req.method)&&req.headers.origin&&req.headers.origin!==config.publicUrl)return fail(403,'security.origin','Unexpected request origin.');
  next();
 });
 app.use('/api', (req,res,next)=>{
  res.set('Cache-Control','no-store');
  if(config.production){const begin=Date.now();res.on('finish',()=>console.log(JSON.stringify({event:'http',requestId:req.requestId,method:req.method,status:res.statusCode,durationMs:Date.now()-begin})))}
  if(Number(req.headers['content-length']||0)>35*1024*1024)fail(413,'request.limit','Request body exceeds 35 MiB.');
  next()
 });
 // Local demo sessions share a loopback IP; routine account switching should not exhaust
 // the production authentication budget. Failed passwords retain the strict limiter.
 const localDemo=req=>config.demo&&!config.production&&!config.trustProxy&&['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress);
 const throttle=(windowMs,limit,extra={})=>rateLimit({windowMs,limit,standardHeaders:'draft-8',legacyHeaders:false,...extra,
  handler:(req,res)=>{const wait=Math.max(1,Math.ceil((req.rateLimit.resetTime-Date.now())/1000));res.set('Retry-After',String(wait)).status(429).json({status:429,code:'rate.limit',detail:'Too many requests. Retry in '+wait+' seconds.',retryAfter:wait})}});
 app.use('/api',throttle(60000,req=>localDemo(req)?3000:600));
 app.use('/api/v1/auth/login',throttle(15*60000,10,{skipSuccessfulRequests:true}));
 const {router,auth}=authFeature(db,config);
 app.use('/api/v1/auth',throttle(15*60000,req=>localDemo(req)?2000:100),router);
 app.use('/api/v1/owner',auth,ownerOnly,ownerRoutes(db,config),ownerPolicyRoutes(db));
 const tenant=express.Router();
 tenant.use(auth,tenantMiddleware(db),permissionMiddleware);
 tenant.use(permissionRoutes(db),invitationsRoutes(db,config),catalogRoutes(db),accountRoutes(db),qaPolicyRoutes(db),policyRoutes(db),workspaceRoutes(db,config),jobRoutes(db),estimateRoutes(db),creativeRoutes(db,config),generationRoutes(db),deliveryRoutes(db),planningRoutes(db),feedbackRoutes(db),operationsRoutes(db),profitabilityRoutes(db),studioRoutes(db),schedulingRoutes(db));
 // Browser iframe and asset requests cannot set X-Tenant-ID. The path is never trusted
 // as authorization: the same session, active membership and resource guards run.
 app.use('/api/v1/t/:tenantId',(req,res,next)=>{req.headers['x-tenant-id']=req.params.tenantId;next()},tenant);
 app.use('/api/v1',tenant);
 app.use('/api',(req,res)=>fail(404,'route.not_found','API route not found.'));
 app.use(express.static(fileURLToPath(new URL('../public/',import.meta.url)),{index:false,maxAge:0}));
 // Only recognized application routes receive the frontend shell; API, health and missing assets retain their own responses.
 app.get(/.*/,(req,res,next)=>{if(!parseRoute(req.path))return next();res.set('Cache-Control','no-store');res.sendFile(fileURLToPath(new URL('../public/index.html',import.meta.url)))});
 app.use((err,req,res,next)=>{
  if(res.headersSent)return next(err);
  let status=500,code='server.error',message='An unexpected server error occurred.';
  if(err instanceof Problem){status=err.status;code=err.code;message=err.message}
  else if(err.code==='LIMIT_FILE_SIZE'||err.code==='LIMIT_FILE_COUNT'||err.code==='LIMIT_PART_COUNT'||err.code==='LIMIT_FIELD_VALUE'){status=413;code='upload.limit';message='Upload exceeds file or batch limits.'}
  else if(err.type==='entity.too.large'){status=413;code='request.limit';message='Request exceeds size limit.'}
  else if(err instanceof SyntaxError){status=422;code='validation.failed';message='Invalid JSON.'}
  else if(err.code?.startsWith('ERR_SQLITE')&&/constraint/i.test(err.message)){status=409;code='data.conflict';message='Duplicate or invalid related record.'}
  else console.error(JSON.stringify({level:'error',requestId:req.requestId,error:err.message,stack:config.production?undefined:err.stack}));
  res.status(status).type('application/problem+json').json({type:'about:blank',status,code,title:message,detail:message,requestId:req.requestId});
 });
 return app;
}
