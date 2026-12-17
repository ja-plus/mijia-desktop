import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';

interface FakeElement {
 setAttribute(name:string,value:string):void;
 removeAttribute(name:string):void;
 hasAttribute(name:string):boolean;
 requestFullscreen:ReturnType<typeof vi.fn>;
 attrs:Set<string>;
}

function fakeElement():FakeElement {
 const attrs=new Set<string>();
 return{attrs,setAttribute:(name)=>attrs.add(name),removeAttribute:(name)=>attrs.delete(name),hasAttribute:(name)=>attrs.has(name),requestFullscreen:vi.fn(async()=>{})};
}

function setup({tauri,linux}:{tauri:boolean;linux:boolean}){
 const bodyClasses=new Set<string>();
 const events:string[]=[];
 const doc={
  fullscreenElement:null as Element|null,
  body:{classList:{add:(name:string)=>bodyClasses.add(name),remove:(name:string)=>bodyClasses.delete(name),contains:(name:string)=>bodyClasses.has(name)}},
  dispatchEvent:vi.fn((event:Event)=>{events.push(event.type);return true;}),
  exitFullscreen:vi.fn(async()=>{doc.fullscreenElement=null;}),
 };
 const listeners=new Map<string,((event:Event)=>void)[]>();
 const win={
  addEventListener:vi.fn((type:string,listener:(event:Event)=>void)=>{listeners.set(type,[...(listeners.get(type)??[]),listener]);}),
  dispatchEvent:vi.fn((event:Event)=>{for(const listener of listeners.get(event.type)??[])listener(event);return true;}),
 };
 const fire=(type:string,detail?:unknown)=>win.dispatchEvent(Object.assign(new Event(type),{detail}));
 vi.stubGlobal('document',doc);vi.stubGlobal('window',win);
 vi.stubGlobal('navigator',{userAgent:linux?'Mozilla/5.0 (X11; Linux x86_64)':'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'});
 let native=false;
 const setNativeFullscreen=vi.fn(async(value:boolean)=>{native=value;fire('desktop-fullscreen-state',value);});
 const nativeFullscreen=vi.fn(()=>native);
 vi.doMock('@tauri-apps/api/core',()=>({isTauri:()=>tauri}));
 vi.doMock('./desktop-fullscreen',()=>({nativeFullscreen,setNativeFullscreen,adoptFullscreen:vi.fn()}));
 return {doc,win,fire,bodyClasses,events,setNativeFullscreen,nativeFullscreen};
}

beforeEach(()=>{vi.resetModules();});
afterEach(()=>{vi.unstubAllGlobals();vi.doUnmock('@tauri-apps/api/core');vi.doUnmock('./desktop-fullscreen');});

describe('element fullscreen',()=>{
 it('uses native window fullscreen on Linux Tauri',async()=>{
  const {bodyClasses,events,setNativeFullscreen}=setup({tauri:true,linux:true});
  const {activeFullscreenElement,exitElementFullscreen,isElementFullscreen,requestElementFullscreen}=await import('./element-fullscreen');
  const element=fakeElement();
  await requestElementFullscreen(element as unknown as HTMLElement);
  expect(element.requestFullscreen).not.toHaveBeenCalled();
  expect(element.attrs.has('data-native-fullscreen')).toBe(true);
  expect(bodyClasses.has('element-native-fullscreen')).toBe(true);
  expect(setNativeFullscreen).toHaveBeenCalledExactlyOnceWith(true);
  expect(activeFullscreenElement()).toBe(element);
  expect(isElementFullscreen(element as unknown as Element)).toBe(true);
  expect(events.filter(type=>type==='fullscreenchange')).toHaveLength(1);
  await exitElementFullscreen();
  expect(element.attrs.has('data-native-fullscreen')).toBe(false);
  expect(bodyClasses.has('element-native-fullscreen')).toBe(false);
  expect(activeFullscreenElement()).toBeNull();
  expect(setNativeFullscreen).toHaveBeenLastCalledWith(false);
  expect(events.filter(type=>type==='fullscreenchange')).toHaveLength(2);
 });

 it('keeps window fullscreen when it was already enabled',async()=>{
  const {nativeFullscreen,setNativeFullscreen}=setup({tauri:true,linux:true});
  const {exitElementFullscreen,requestElementFullscreen}=await import('./element-fullscreen');
  nativeFullscreen.mockReturnValue(true);
  const element=fakeElement();
  await requestElementFullscreen(element as unknown as HTMLElement);
  expect(setNativeFullscreen).not.toHaveBeenCalled();
  await exitElementFullscreen();
  expect(setNativeFullscreen).not.toHaveBeenCalled();
 });

 it('keeps the DOM fullscreen API elsewhere',async()=>{
  const {doc,setNativeFullscreen}=setup({tauri:true,linux:false});
  const {activeFullscreenElement,exitElementFullscreen,requestElementFullscreen}=await import('./element-fullscreen');
  const element=fakeElement();
  element.requestFullscreen.mockImplementation(async()=>{doc.fullscreenElement=element as unknown as Element;});
  doc.exitFullscreen.mockImplementation(async()=>{doc.fullscreenElement=null;});
  await requestElementFullscreen(element as unknown as HTMLElement);
  expect(element.requestFullscreen).toHaveBeenCalledOnce();
  expect(setNativeFullscreen).not.toHaveBeenCalled();
  expect(activeFullscreenElement()).toBe(element);
  await exitElementFullscreen();
  expect(doc.exitFullscreen).toHaveBeenCalledOnce();
  expect(activeFullscreenElement()).toBeNull();
 });

 it('clears virtual ownership when the window leaves fullscreen',async()=>{
  const {fire,events}=setup({tauri:true,linux:true});
  const {activeFullscreenElement,requestElementFullscreen}=await import('./element-fullscreen');
  const element=fakeElement();
  await requestElementFullscreen(element as unknown as HTMLElement);
  fire('desktop-fullscreen-state',false);
  expect(activeFullscreenElement()).toBeNull();
  expect(element.attrs.has('data-native-fullscreen')).toBe(false);
  expect(events.filter(type=>type==='fullscreenchange')).toHaveLength(2);
 });
});
