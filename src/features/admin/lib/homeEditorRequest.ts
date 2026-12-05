/** Bound Home editor reads and acknowledged writes; never retry an uncertain mutation. */
export function homeEditorRequest<T>(signal:AbortSignal,work:(signal:AbortSignal)=>PromiseLike<T>,timeoutMs=10000):Promise<T>{
  return new Promise((resolve,reject)=>{
    const controller=new AbortController();let finished=false;
    const finish=(ok:boolean,value?:T,error?:unknown)=>{
      if(finished)return;finished=true;clearTimeout(timer);signal.removeEventListener('abort',cancel);
      if(ok)resolve(value as T);
      else{controller.abort();reject(error instanceof Error?error:new Error('Request could not be confirmed. Reload before retrying.'));}
    };
    const cancel=()=>finish(false);
    const timer=setTimeout(cancel,timeoutMs);
    signal.addEventListener('abort',cancel,{once:true});
    if(signal.aborted){cancel();return;}
    void Promise.resolve().then(()=>{if(!finished)return work(controller.signal).then(value=>finish(true,value),error=>finish(false,undefined,error));}).catch(error=>finish(false,undefined,error));
  });
}
