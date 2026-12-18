import { createApp,loadConfig } from './app.js';
import { openDb } from './db.js';
import { processSchedules } from './features/scheduling.js';
import { processDeadlineAlerts } from './features/deadline-alerts.js';
const config=loadConfig(),db=openDb(),app=createApp({db,config});
const server=app.listen(config.port,process.env.HOST||'0.0.0.0',()=>console.log(JSON.stringify({level:'info',event:'listening',port:config.port,demo:config.demo})));
server.requestTimeout=120000;server.headersTimeout=15000;
function tick(){try{const r=processSchedules(db);if(r.created||r.blocked)console.log(JSON.stringify({event:'recurring.process',...r}))}catch(e){console.error(JSON.stringify({event:'recurring.error',error:e.message}))}try{const sent=processDeadlineAlerts(db);if(sent)console.log(JSON.stringify({event:'deadlines.process',sent}))}catch(e){console.error(JSON.stringify({event:'deadlines.error',error:e.message}))}}
const timer=setInterval(tick,60000);timer.unref();tick();
function stop(){clearInterval(timer);server.close(()=>{db.close();process.exit(0)});setTimeout(()=>process.exit(1),10000).unref()}
process.on('SIGINT',stop);process.on('SIGTERM',stop);
