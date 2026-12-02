/* TUBOO same-origin FFmpeg worker. Kept self-contained to avoid cross-origin module-worker imports. */
let core = null;
const T = {LOAD:"LOAD",EXEC:"EXEC",WRITE_FILE:"WRITE_FILE",READ_FILE:"READ_FILE",DELETE_FILE:"DELETE_FILE",RENAME:"RENAME",CREATE_DIR:"CREATE_DIR",LIST_DIR:"LIST_DIR",DELETE_DIR:"DELETE_DIR",ERROR:"ERROR",LOG:"LOG",PROGRESS:"PROGRESS",MOUNT:"MOUNT",UNMOUNT:"UNMOUNT"};
const postError=(id,e)=>self.postMessage({id,type:T.ERROR,data:String(e&&e.message||e)});
async function load(cfg){
  const coreURL=cfg.coreURL;
  const wasmURL=cfg.wasmURL || coreURL.replace(/\.js(?:\?.*)?$/,".wasm");
  const mod=await import(/* @vite-ignore */ coreURL);
  const factory=mod.default || mod.createFFmpegCore;
  if(!factory) throw new Error("FFmpeg core module factory not found");
  core=await factory({mainScriptUrlOrBlob:coreURL+"#"+btoa(JSON.stringify({wasmURL,workerURL:""}))});
  core.setLogger(d=>self.postMessage({type:T.LOG,data:d}));
  core.setProgress(d=>self.postMessage({type:T.PROGRESS,data:d}));
  return true;
}
self.onmessage=async ({data:{id,type,data}})=>{
 try{
  let out;
  if(type!==T.LOAD&&!core) throw new Error("FFmpeg is not loaded");
  switch(type){
   case T.LOAD: out=await load(data); break;
   case T.EXEC: core.setTimeout(data.timeout??-1); core.exec(...data.args); out=core.ret; core.reset(); break;
   case T.WRITE_FILE: core.FS.writeFile(data.path,data.data); out=true; break;
   case T.READ_FILE: out=core.FS.readFile(data.path,{encoding:data.encoding}); break;
   case T.DELETE_FILE: core.FS.unlink(data.path); out=true; break;
   case T.RENAME: core.FS.rename(data.oldPath,data.newPath); out=true; break;
   case T.CREATE_DIR: core.FS.mkdir(data.path); out=true; break;
   case T.LIST_DIR: out=core.FS.readdir(data.path).map(name=>{const st=core.FS.stat(data.path+"/"+name);return {name,isDir:core.FS.isDir(st.mode)}}); break;
   case T.DELETE_DIR: core.FS.rmdir(data.path); out=true; break;
   case T.MOUNT: {const fs=core.FS.filesystems[data.fsType];out=!!fs;if(fs)core.FS.mount(fs,data.options,data.mountPoint);break;}
   case T.UNMOUNT: core.FS.unmount(data.mountPoint); out=true; break;
   default: throw new Error("Unknown FFmpeg worker message: "+type);
  }
  const transfer=out instanceof Uint8Array?[out.buffer]:[];
  self.postMessage({id,type,data:out},transfer);
 }catch(e){postError(id,e);}
};