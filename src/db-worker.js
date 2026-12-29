import {workerData,parentPort} from 'node:worker_threads'
import {connect,createStore} from './store.js'
import {createViews} from './views.js'
const {path,writer}=workerData
const store=writer?createStore(path):null
const db=store?.db||connect(path)
const methods=writer?{...store,context(id){
 const c=store.getCall(id)
 return {call:{...c,caseId:db.prepare('SELECT id FROM cases WHERE callId=?').get(id)?.id},person:store.profile(c.person)}
}}:createViews(db)
parentPort.on('message',({method,args})=>{
 try{parentPort.postMessage({value:methods[method](...args)})}
 catch(error){
  const status=error.status||([5,6].includes(error.errcode)?503:500)
  parentPort.postMessage({error:error.status?error.message:'Không thể truy cập dữ liệu. Hãy thử lại.',status})
 }
})
parentPort.postMessage({ready:true})
