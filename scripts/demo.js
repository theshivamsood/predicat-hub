import { openDb,transaction,run,get } from '../src/db.js';
import { id,now,json } from '../src/shared.js';
import { hashPassword } from '../src/features/auth.js';
import { createJob } from '../src/features/jobs.js';
import { recordAssignment } from '../src/features/accounts.js';
if(process.env.NODE_ENV==='production')throw Error('Demo data is prohibited in production.');
const db=openDb(),pw='PredicatDemo!2026';
if(get(db,"SELECT 1 FROM tenants WHERE slug='predicat-demo'")){console.log('Demo already initialized.');db.close();process.exit(0)}
const users={};
transaction(db,()=>{
 for(const [key,name,owner] of [['owner','Platform Owner',1],['admin','Studio Admin',0],['pm','Alex Morgan',0],['dev','Sam Rivera',0],['agency','Ine Jacobs',0],['agency2','Esther Laurent',0],['review','Elise Martin',0],['other','Other Studio',0]]){
  users[key]=id();run(db,'INSERT INTO users(id,name,email,password_hash,owner,created_at) VALUES(?,?,?,?,?,?)',users[key],name,key+'@demo.test',hashPassword(pw),owner,now())
 }
 const tid=id(),o1=id(),o2=id(),o3=id(),client=id(),c2=id(),p1=id(),p2=id(),ca=id(),cb=id(),cc=id(),t2=id(),otherorg=id(),otherorder=id(),otherclient=id(),othercampaign=id();
 run(db,'INSERT INTO tenants(id,name,slug,plan,studio_enabled,created_at) VALUES(?,?,?,?,?,?)',tid,'Predicat Studio','predicat-demo','Pro Studio',1,now());
 run(db,'INSERT INTO tenants(id,name,slug,created_at) VALUES(?,?,?,?)',t2,'North Studio','north-demo',now());
 for(const [t,o,n,type] of [[tid,o1,'Predicat Studio','studio'],[tid,o2,'Acme Agency','ordering'],[tid,o3,'Atlas Brand','customer'],[t2,otherorg,'North Studio','studio'],[t2,otherorder,'Other Agency','ordering']])run(db,'INSERT INTO organizations VALUES(?,?,?,?)',t,o,n,type);
 for(const [t,key,license,role,org] of [[tid,'admin','Basic','TenantAdmin',o1],[tid,'pm','Pro','ProductionManager',o1],[tid,'dev','Basic','Developer',o1],[tid,'agency','Free','OrderingCustomer',o2],[tid,'agency2','Free','OrderingCustomer',o2],[tid,'review','Free','EndCustomerReviewer',o3],[t2,'other','Basic','ProductionManager',otherorg]]){run(db,'INSERT INTO tenant_users VALUES(?,?,?,1)',t,users[key],license);run(db,'INSERT INTO grants VALUES(?,?,?,?,?,NULL,NULL)',t,id(),users[key],role,org)}
 run(db,'INSERT INTO clients VALUES(?,?,?,?,?,?)',tid,client,'Atlas',''+o2,o3,now());run(db,'INSERT INTO clients VALUES(?,?,?,?,?,?)',tid,c2,'Northstar',o2,null,now());run(db,'INSERT INTO clients VALUES(?,?,?,?,?,?)',t2,otherclient,'Other Client',otherorder,null,now());
 run(db,'INSERT INTO products VALUES(?,?,?,?)',tid,p1,client,'Seasonal');run(db,'INSERT INTO products VALUES(?,?,?,?)',tid,p2,c2,'Digital');
 for(const [t,c,cid,p,name] of [[tid,ca,client,p1,'Winter collection'],[tid,cb,client,p1,'New year campaign'],[tid,cc,c2,p2,'Always on'],[t2,othercampaign,otherclient,null,'Private campaign']])run(db,'INSERT INTO campaigns VALUES(?,?,?,?,?)',t,c,cid,p,name);
 for(const key of ['pm','dev'])run(db,'INSERT INTO rate_cards VALUES(?,?,?,?,?,?)',tid,id(),users[key],'2020-01-01',9500,key==='pm'?6500:4500);
 const ctx={tenant:get(db,'SELECT * FROM tenants WHERE id=?',tid),user:{id:users.pm},license:'Pro',grants:[{role:'ProductionManager',org_id:o1}]};
 const due=delta=>new Date(Date.now()+delta*86400000).toISOString().slice(0,10);
 for(const [title,camp,c,type,days] of [['Winter display master',ca,client,'HTML5',-2],['New year retargeting',cb,client,'Animated',3],['Product launch banner',cc,c2,'Static',7],['Seasonal high impact',ca,client,'High impact',14],['Always-on display',cc,c2,'HTML5',null]]){
  const jid=createJob(db,ctx,{clientId:c,campaignId:camp,title,type,brief:'Create display banner assets using the supplied brand guidelines. Deliver the approved master and localized formats.',workflow:c===client?'ThreeParty':'Direct',languages:['EN','FR','NL'],masterLang:'EN',formats:['300x250'],revisionLimit:2,supplementRequired:true,deadline:days===null?null:due(days)});
  run(db,'UPDATE jobs SET pm_id=?,developer_id=? WHERE tenant_id=? AND id=?',users.agency,users.dev,tid,jid);recordAssignment(db,tid,jid,'account',null,users.agency,users.pm,'Demo assignment');recordAssignment(db,tid,jid,'developer',null,users.dev,users.pm,'Demo assignment')
 }
 const ctx2={tenant:get(db,'SELECT * FROM tenants WHERE id=?',t2),user:{id:users.other},license:'Basic',grants:[{role:'ProductionManager',org_id:otherorg}]};
 createJob(db,ctx2,{clientId:otherclient,campaignId:othercampaign,title:'Private job — North Studio',type:'Static',brief:'Tenant isolation demonstration',workflow:'Direct',languages:['EN'],masterLang:'EN',formats:['300x250'],revisionLimit:2,supplementRequired:true});
 run(db,'INSERT INTO templates VALUES(?,?,?,?,?,1,?,?)',tid,id(),client,'Atlas display master',json({width:300,height:250,background:'#142c42',duration:8,layers:[{id:id(),type:'rectangle',name:'Accent',x:18,y:22,width:60,height:5,color:'#ffffff',background:'#72e5bf',opacity:1,fontSize:16,content:'',animations:[]},{id:id(),type:'text',name:'Headline',x:18,y:55,width:260,height:100,color:'#ffffff',background:'#000000',opacity:1,fontSize:34,content:'Make it\nmemorable.',animations:[{type:'fade',start:0,duration:1}]}]}),now(),now());
});
console.log('Demo initialized. Password for all demo accounts: '+pw+'\nowner, admin, pm, dev, agency, agency2, review, other @demo.test');
db.close();
