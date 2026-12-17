import {isTauri} from '@tauri-apps/api/core';
import {nativeFullscreen,setNativeFullscreen} from './desktop-fullscreen';

/**
 * WebKitGTK on Linux aborts inside Mesa/Skia when an element enters HTML5
 * fullscreen, so use the native window fullscreen there and emulate the
 * element ownership with a marker attribute. Other builds keep the DOM API.
 */
let virtualElement:HTMLElement|null=null;
let enabledNative=false;
let subscribed=false;

function usesNativeWindow():boolean{
 return isTauri()&&typeof navigator!=='undefined'&&/Linux/i.test(navigator.userAgent);
}

function clearVirtual():void{
 const element=virtualElement;
 virtualElement=null;
 element?.removeAttribute('data-native-fullscreen');
 document.body.classList.remove('element-native-fullscreen');
}

function notifyFullscreenChange():void{
 document.dispatchEvent(new Event('fullscreenchange'));
}

function subscribeNativeSync():void{
 if(subscribed||typeof window==='undefined'||typeof document==='undefined')return;
 subscribed=true;
 window.addEventListener('desktop-fullscreen-state',event=>{
  if((event as CustomEvent<boolean>).detail!==false||!virtualElement)return;
  enabledNative=false;clearVirtual();notifyFullscreenChange();
 });
}

export function activeFullscreenElement():Element|null{
 return document.fullscreenElement??virtualElement;
}

export function isElementFullscreen(element:Element|null|undefined):boolean{
 return !!element&&activeFullscreenElement()===element;
}

export async function requestElementFullscreen(element:HTMLElement):Promise<void>{
 if(!usesNativeWindow()){
  if(document.fullscreenElement===element)return;
  await element.requestFullscreen();
  return;
 }
 subscribeNativeSync();
 if(virtualElement===element)return;
 clearVirtual();
 virtualElement=element;
 element.setAttribute('data-native-fullscreen','');
 document.body.classList.add('element-native-fullscreen');
 try{
  if(!nativeFullscreen()){enabledNative=true;await setNativeFullscreen(true);}
 }catch(error){
  enabledNative=false;
  if(virtualElement===element)clearVirtual();
  notifyFullscreenChange();
  throw error;
 }
 notifyFullscreenChange();
}

export async function exitElementFullscreen():Promise<void>{
 if(!usesNativeWindow()){
  if(document.fullscreenElement)await document.exitFullscreen();
  return;
 }
 subscribeNativeSync();
 if(document.fullscreenElement){await document.exitFullscreen();return;}
 const ownsNative=enabledNative;enabledNative=false;
 if(virtualElement){clearVirtual();notifyFullscreenChange();}
 if(ownsNative&&nativeFullscreen())await setNativeFullscreen(false);
}
