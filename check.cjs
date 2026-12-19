const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=fs.existsSync(path.join(__dirname,'dist/index.html'))?path.join(__dirname,'dist'):__dirname;
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const html=read('index.html'), app=read('app.js');
const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);assert.equal(ids.length,new Set(ids).size,'Duplicate HTML IDs');
for(const m of html.matchAll(/(?:src|href)="([^"]+)"/g))if(!/^(https?:|#)/.test(m[1]))assert(fs.existsSync(path.join(root,m[1])),m[1]);
for(const id of ['geology','points','lines','polygons'])assert(html.includes('data-source="'+id+'"'));
const raw={};
for(const [id,count,types] of [['geology',2,['Polygon','MultiPolygon']],['points',13,['Point']],['lines',13,['LineString','MultiLineString']],['polygons',13,['Polygon','MultiPolygon']]]){
 const d=JSON.parse(read('assets/data/'+id+'.geojson'));raw[id]=d;
 assert.equal(d.type,'FeatureCollection');assert.equal(d.features.length,count);
 for(const f of d.features){assert(types.includes(f.geometry.type));assert(f.properties.source&&f.properties.name);}
}
assert.deepEqual(raw.geology.features.map(f=>f.properties.code).sort(),['N','P']);
assert.equal(new Set(raw.geology.features.map(f=>f.properties.color)).size,2);
assert.equal(JSON.parse(read('assets/data/layers.json')).layers.length,6);
// Unit check: source visibility logic, opacity, and manual drawing isolation.
const ui=new Map();
function make(){return {children:[],classList:{toggle(){}},style:{},setAttribute(){},append(...a){this.children.push(...a)},replaceChildren(){this.children=[]},addEventListener(){}}}
const document={getElementById(id){if(!ui.has(id))ui.set(id,make());return ui.get(id)},querySelectorAll(){return []},createElement(){return make()}};
const active=new Set();
const mockMap={hasLayer:l=>active.has(l),removeLayer:l=>active.delete(l),attributionControl:{addAttribution(){}}};
const L={geoJSON(data,options){const layer={data,options,addTo(m){active.add(this);return this}};return layer;}};
const ctx=vm.createContext({document,window:{},console,L,mockMap,raw,confirm:()=>true,localStorage:{setItem(){}},setTimeout:()=>0,clearTimeout(){},fetch:async url=>({ok:true,json:async()=>raw[url.match(/([a-z]+)\.geojson$/)[1]]})});
vm.runInContext(app.replace(/\binit\(\);\s*$/,''),ctx);
vm.runInContext('map=mockMap;',ctx);
(async()=>{
 await vm.runInContext('loadSources()',ctx);
 assert.equal(active.size,3);
 for(const id of Object.keys(raw)){
  vm.runInContext('setSource('+JSON.stringify(id)+',false)',ctx);
  assert(!vm.runInContext('map.hasLayer(sourceGroups['+JSON.stringify(id)+'])',ctx));
  vm.runInContext('setSource('+JSON.stringify(id)+',true)',ctx);
  assert(vm.runInContext('map.hasLayer(sourceGroups['+JSON.stringify(id)+'])',ctx));
 }
 assert.equal(active.size,4);
 vm.runInContext('setSourceOpacity("geology",35)',ctx);
 assert.equal(vm.runInContext('sourceStyle(sourceDef("geology"),sourceData.geology.features[0]).fillOpacity',ctx),.35);
 vm.runInContext('rebuildSources()',ctx);assert.equal(active.size,4);
 vm.runInContext("drawFeatures=[{id:'manual'}];const manual={};vectorLayers.set('manual',manual);mockMap.hasLayer(manual);clearVectors();",ctx);
 assert.equal(vm.runInContext('vectorLayers.size',ctx),0);
 assert.equal(vm.runInContext('drawFeatures.length',ctx),0);
 assert.equal(active.size,4);
 console.log('OK: 4 source layers, 41 vector features, geology categories, toggles, opacity, six rasters, local assets.');
})().catch(err=>{console.error(err);process.exitCode=1;});
