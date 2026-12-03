
const $=id=>document.getElementById(id), stamp=()=>new Date().toLocaleString('id-ID',{dateStyle:'medium',timeStyle:'short'}), uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,5);
const DOCUMENT_PURPOSES=['For Information','For Review','For Approval','For Construction'];
let editorDocuments=new Map();
let attachmentTarget=null,attachmentDBPromise=null,previewObjectURL=null;
let openTaskDetails=new Set(),attachmentBusy=false;
let ganttCollapsed=new Set(),ganttEditingKey=null;
let tasks=[],subs=[],folders=[],notes=[];
const PROJECT_STAGES=['Preparation','On Going','Finishing','Done'];
let projectRecords=[],selectedProjectKey=null;
try{projectRecords=JSON.parse(localStorage.getItem('imxProjects'))||[];if(!Array.isArray(projectRecords))projectRecords=[]}catch(e){projectRecords=[]}
let deadlineFilter="all", draftTimer, draftPaused=false;
const expandedProgressGroups=new Set();
const collapsedSubtaskDetails=new Set();
const collapsedSubSubtaskNotes=new Set();
function toggleSubtaskDetails(tid,sid){const key=tid+"::"+sid;if(collapsedSubtaskDetails.has(key))collapsedSubtaskDetails.delete(key);else collapsedSubtaskDetails.add(key);render()}
function toggleSubSubtaskNote(tid,sid,cid){const key=tid+"::"+sid+"::"+cid;if(collapsedSubSubtaskNotes.has(key))collapsedSubSubtaskNotes.delete(key);else collapsedSubSubtaskNotes.add(key);render()}
function toggleProgressGroup(key){if(expandedProgressGroups.has(key))expandedProgressGroups.delete(key);else expandedProgressGroups.add(key);render()}
function expandAllProgress(){folders.forEach(f=>{const fk='folder::'+f.id;expandedProgressGroups.add(fk);tasks.filter(t=>t.folderId===f.id).forEach(t=>expandedProgressGroups.add(fk+'::project::'+(t.project||'Tanpa project')))});if(tasks.some(t=>!t.folderId)){expandedProgressGroups.add('folder::__unassigned__');tasks.filter(t=>!t.folderId).forEach(t=>expandedProgressGroups.add('folder::__unassigned__::project::'+(t.project||'Tanpa project')))}render()}
function collapseAllProgress(){expandedProgressGroups.clear();render()}
function groupButton(key,label,count,kind,isCollapsed){const safeKey=encodeURIComponent(key).replace(/'/g,'%27');return `<div class="${kind}-head" role="button" tabindex="0" aria-expanded="${!isCollapsed}" onclick="toggleProgressGroup(decodeURIComponent('${safeKey}'))" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();toggleProgressGroup(decodeURIComponent('${safeKey}'))}"><span class="tree-triangle">${isCollapsed?'▶':'▼'}</span><span>${label}</span><span class="tree-count">${count}</span></div>`}
const defaultFolders=[{id:'folder-it',name:'IT',description:'Pekerjaan IT dan pengembangan sistem'},{id:'folder-simulasi',name:'Simulasi',description:'Pekerjaan CFD, FEA, dan engineering simulation'},{id:'folder-internal',name:'Internal Management',description:'Pekerjaan internal dan manajemen perusahaan'}];
const seed=[{id:'a1',title:'Review hasil simulasi CFD',project:'SO2 Scrubber',pic:'Engineer A',due:'2026-10-15',status:'In Progress',note:'Periksa konvergensi sebelum laporan final.',updated:'12 Okt 2026, 14.30',subs:[{id:uid(),title:'Periksa residual solver',detail:'Pastikan residual memenuhi kriteria.',pic:'Engineer C',due:'2026-10-13',done:true},{id:uid(),title:'Validasi pressure drop',detail:'Bandingkan dengan basis desain.',pic:'Engineer A',due:'2026-10-14',done:false}]},{id:'a2',title:'Revisi laporan FEA',project:'Tank 190D-19',pic:'Engineer B',due:'2026-10-14',status:'Review',note:'Draft siap diperiksa.',updated:'12 Okt 2026, 15.45',subs:[{id:uid(),title:'Perbarui tabel hasil',detail:'',pic:'Engineer B',due:'2026-10-14',done:true}]}];
function persist(){if($('registerView').classList.contains('active'))renderRegister();localStorage.setItem('imxSimpleTasks',JSON.stringify(tasks));localStorage.setItem('imxTaskFolders',JSON.stringify(folders));render();renderDashboard();renderFolders();refreshFolderSelect();renderProjects();if($('ganttView').classList.contains('active'))renderGantt()}
function persistNotes(){localStorage.setItem('imxSimpleNotes',JSON.stringify(notes));renderNotes()}
function refreshFolderSelect(){const el=$('folder');if(el){const current=el.value;el.innerHTML='<option value="">Tanpa folder</option>'+folders.map(f=>`<option value="${esc(f.id)}">${esc(f.name)}</option>`).join('');if(folders.some(f=>f.id===current))el.value=current}refreshNoteFolderSelect()}
function refreshNoteFolderSelect(){for(const id of ['noteFolder','noteFolderFilter','inputNoteFolder']){const el=$(id);if(!el)continue;const current=el.value;const all=id==='noteFolderFilter'?'<option value="all">Semua folder</option>':'<option value="">Umum / tanpa folder</option>';el.innerHTML=all+folders.map(f=>`<option value="${esc(f.id)}">${esc(f.name)}</option>`).join('');if([...el.options].some(o=>o.value===current))el.value=current;else if(id==='noteFolderFilter')el.value='all'}}
function esc(s=''){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}

const DEFAULT_LEVEL_NAMES=['Task','Subtask','Sub-subtask','Detail subtask','Subtask level 4','Subtask level 5'];
let levelNames=DEFAULT_LEVEL_NAMES.slice(0,3);
function normalizeNode(node,depth=0){
 const n={
  ...node,
  id:node.id||uid(),
  title:node.title||'',
  detail:node.detail||node.description||'',
  pic:node.pic||'',
  due:node.due||node.deadline||'',
  done:!!node.done
 };
 const oldChildren=Array.isArray(node.children)?node.children:[];
 n.children=oldChildren.map(c=>normalizeNode(c,depth+1));
 return n;
}
function normalizeTaskTree(t){
 let roots=Array.isArray(t.subs)?t.subs:[];
 roots=roots.map(n=>normalizeNode(n,1));
 let names=Array.isArray(t.levelNames)&&t.levelNames.length>=2?t.levelNames.slice():DEFAULT_LEVEL_NAMES.slice(0,3);
 if(names.length<2)names=DEFAULT_LEVEL_NAMES.slice(0,3);
 return {...t,id:t.id||uid(),title:String(t.title||''),status:['Open','In Progress','Review','Done'].includes(t.status)?t.status:'Open',subs:roots,levelNames:names};
}
function renderLevelNames(){
 const count=Math.max(2,Math.min(20,Number($('levelCount').value)||3));
 $('levelCount').value=count;
 while(levelNames.length<count)levelNames.push(`Subtask level ${levelNames.length}`);
 levelNames=levelNames.slice(0,count);
 $('levelNames').innerHTML=levelNames.map((name,i)=>`<label class="level-name-item"><small>${i+1}.</small><input aria-label="Nama level ${i+1}" value="${esc(name)}" ${i===0?'readonly':''} oninput="levelNames[${i}]=this.value;renderSubEdit()"></label>`).join('');
 $('detailTreeTitle').textContent=`Detail Task · ${count} Level`;
 $('addSub').textContent=`＋ Tambah ${levelNames[1]||'Subtask'}`;
 renderSubEdit();
}
function getNodeAt(path){
 let list=subs,node=null;
 for(const index of path){node=list?.[index];if(!node)return null;list=node.children}
 return node;
}
function addTreeNode(path=[]){
 let list=subs;
 for(const index of path){const node=list?.[index];if(!node)return;list=node.children||(node.children=[])}
 list.push({id:uid(),title:'',detail:'',pic:'',due:'',done:false,children:[]});
 renderSubEdit();
}
function removeTreeNode(path){
 if(!path.length)return;
 const parentPath=path.slice(0,-1),index=path[path.length-1];
 let list=subs;
 for(const i of parentPath){const node=list?.[i];if(!node)return;list=node.children||(node.children=[])}
 list.splice(index,1);renderSubEdit();
}
function setTreeValue(path,key,value){const node=getNodeAt(path);if(node)node[key]=value}
function renderTreeEditor(nodes,depth=1,parentPath=[]){
 if(depth>=levelNames.length)return '';
 return nodes.map((node,index)=>{
  const path=[...parentPath,index],pathArg=encodeURIComponent(JSON.stringify(path));
  const canAdd=depth<levelNames.length-1;
  return `<div class="tree-editor-node level-${Math.min(depth+1,20)}"><div class="tree-editor-meta">${esc(levelNames[depth]||`Level ${depth+1}`)} · Level ${depth+1}</div><div class="tree-editor-fields"><input placeholder="Nama ${esc(levelNames[depth]||'detail task')}" value="${esc(node.title)}" oninput="setTreeValue(${JSON.stringify(path)},'title',this.value)"><input placeholder="Deskripsi / catatan (opsional)" value="${esc(node.detail||'')}" oninput="setTreeValue(${JSON.stringify(path)},'detail',this.value)"><input placeholder="PIC (opsional)" value="${esc(node.pic||'')}" oninput="setTreeValue(${JSON.stringify(path)},'pic',this.value)"><div class="detail-dates"><label>Tanggal mulai<input type="date" min="1900-01-01" max="2200-12-31" value="${esc(node.start||'')}" oninput="setTreeValue(${JSON.stringify(path)},'start',this.value)"></label><label>Deadline<input type="date" min="1900-01-01" max="2200-12-31" value="${esc(node.due||'')}" oninput="setTreeValue(${JSON.stringify(path)},'due',this.value)"></label></div><button type="button" class="small" onclick="removeTreeNode(JSON.parse(decodeURIComponent('${pathArg}')))">Hapus</button></div>${editorDocumentPanel(node)}${canAdd?`<div class="tree-editor-actions"><button type="button" class="small" onclick="addTreeNode(JSON.parse(decodeURIComponent('${pathArg}')))">＋ Tambah ${esc(levelNames[depth+1]||'Level berikutnya')}</button></div>`:''}${node.children?.length?renderTreeEditor(node.children,depth+1,path):canAdd?`<div class="subsub-empty">Belum ada ${esc(levelNames[depth+1]||'detail berikutnya')}.</div>`:''}</div>`;
 }).join('');
}
function renderSubEdit(){
 syncTaskProjectTarget();
 $('rootDocuments').innerHTML=editorDocumentPanel(null);
 $('subEdit').innerHTML=subs.length?renderTreeEditor(subs,1):'<div class="subsub-empty" style="padding:12px 2px">Belum ada detail task. Tambahkan level detail jika diperlukan.</div>';
}
function reset(){
 editorDocuments.clear();
 clearTimeout(draftTimer);$('form').reset();$('id').value='';$('formError').classList.add('hidden');subs=[];levelNames=DEFAULT_LEVEL_NAMES.slice(0,3);
 $('levelCount').value=3;$('formTitle').textContent='Tambah Task';$('delete').classList.add('hidden');
 renderLevelNames();
}


function edit(id){
 const raw=tasks.find(x=>x.id===id);if(!raw)return;editorDocuments.clear();const t=normalizeTaskTree(raw);
 if($('inputProjectSection'))$('inputProjectSection').open=true;
 $('id').value=t.id;$('title').value=t.title;$('project').value=t.project||'';
 refreshFolderSelect();$('folder').value=t.folderId||'';$('pic').value=t.pic||'';
 $('taskStart').value=t.start||'';$('due').value=t.due||'';$('status').value=t.status;$('note').value=t.note||'';
 subs=JSON.parse(JSON.stringify(t.subs||[]));levelNames=(t.levelNames||DEFAULT_LEVEL_NAMES.slice(0,3)).slice(0,20);
 $('levelCount').value=levelNames.length;$('formTitle').textContent='Edit Task';$('delete').classList.remove('hidden');
 clearTimeout(draftTimer);$('formError').classList.add('hidden');showView('inputView');renderLevelNames();$('form').scrollIntoView({behavior:'smooth',block:'start'});
}
function toggleTask(id,done){let t=tasks.find(x=>x.id===id);if(!t)return;const now=stamp();t.status=done?'Done':'In Progress';t.updated=now;t.note=((t.note||'').trim()+'\n['+now+'] Status diubah menjadi '+t.status+'.').trim();persist()}
function findNodeByPath(tid,path){
 const t=tasks.find(x=>x.id===tid);if(!t)return null;
 let list=t.subs||[],node=null;
 for(const index of path){node=list?.[index];if(!node)return null;list=node.children||[]}
 return node;
}
function toggleTreeNode(tid,path,done){
 const node=findNodeByPath(tid,path);if(!node)return;node.done=done;
 const t=tasks.find(x=>x.id===tid);t.updated=stamp();persist();
}
function renderTreeChecklist(t,nodes,depth=1,parentPath=[]){
 if(!nodes?.length)return '';
 return nodes.map((node,index)=>{
  const path=[...parentPath,index],pathArg=encodeURIComponent(JSON.stringify(path));
  const hasChildren=!!node.children?.length,done=node.done?'subsub-done':'';
  const metaParts=[];
  if(node.pic) metaParts.push(`<span class="sub-pic-badge">PIC: ${esc(node.pic)}</span>`);
  if(node.start) metaParts.push(`<span class="sub-due-badge">Mulai: ${esc(projectDate(node.start))}</span>`);
  if(node.due) metaParts.push(`<span class="sub-due-badge">Deadline: ${esc(node.due)}</span>`);
  const metaHtml=metaParts.length?`<span class="sub-meta-wrap">${metaParts.join('')}</span>`:'';
  return `<div class="tree-display-node ${done}" style="--depth:${Math.min(depth-1,12)}"><input type="checkbox" ${node.done?'checked':''} aria-label="${esc(levelNamesForTask(t,depth))} selesai" onchange="toggleTreeNode(${jsArg(t.id)},JSON.parse(decodeURIComponent('${pathArg}')),this.checked)"><div class="tree-display-content"><div class="tree-display-title"><span><strong>${esc(node.title||levelNamesForTask(t,depth)+' tanpa nama')}</strong></span>${metaHtml}</div>${node.detail?`<div class="tree-display-detail">${esc(node.detail)}</div>`:''}${attachmentButton(t.id,node.id,node.attachments)}${hasChildren?`<div class="tree-display-children">${renderTreeChecklist(t,node.children,depth+1,path)}</div>`:''}</div></div>`;
 }).join('');
}
function levelNamesForTask(t,depth){return (t.levelNames||DEFAULT_LEVEL_NAMES)[depth]||`Level ${depth+1}`}

function renderTaskCard(t){
 t=normalizeTaskTree(t);
 const folderName=folders.find(f=>f.id===t.folderId)?.name||'Tanpa folder';
 return `<article class="task ${t.status==='Done'?'done':''}"><div class="taskrow"><input type="checkbox" ${t.status==='Done'?'checked':''} aria-label="Tandai selesai" onchange="toggleTask(${jsArg(t.id)},this.checked)"><div class="grow"><div class="tasktitle">${esc(t.title)}</div><div class="task-meta-chips"><span>${esc(t.project||'Tanpa project')}</span><span>PIC: ${esc(t.pic||'Belum ditentukan')}</span><span class="${t.status!=='Done'&&t.due&&t.due<localDate()?'late':t.due===localDate()?'today':''}">${dueLabel(t)}</span></div></div><span class="tag status-tag status-${esc(t.status.toLowerCase().replace(/\s+/g,'-'))}">${esc(t.status)}</span></div>${attachmentButton(t.id,null,t.attachments)}${t.note?`<div class="meta">${esc(t.note)}</div>`:''}${(t.subs||[]).length?`<details class="task-details" data-task-details="${esc(t.id)}" ${openTaskDetails.has(t.id)?'open':''}><summary>Lihat detail pekerjaan · ${countNodes(t.subs)} detail</summary><div class="subtasks">${renderTreeChecklist(t,t.subs,1)}</div></details>`:''}<div class="last">Last Update: ${esc(t.updated||'—')}</div><div class="actions"><label class="task-status-label">Status <select aria-label="Status ${esc(t.title)}" onchange="changeTaskStatus(${jsArg(t.id)},this.value)">${['Open','In Progress','Review','Done'].map(v=>`<option ${t.status===v?'selected':''}>${purposeLabel(v)}</option>`).join('')}</select></label><button type="button" class="small" onclick="edit(${jsArg(t.id)});showView('inputView')">Edit task</button>${t.status==='Done'?`<button type="button" class="small blue" onclick="reopenTask(${jsArg(t.id)})">Kembalikan ke Progress</button><button type="button" class="small" onclick="reviseTask(${jsArg(t.id)})">＋ Buat Revisi / Tambahan</button>`:''}</div></article>`;
}

function render(){
 let q=$('search').value.toLowerCase(),f=$('filter').value;
 let matches=tasks.filter(t=>(f==='all'||t.status===f||(f==='working'&&['In Progress','Review'].includes(t.status)))&&t.status!=='Done'&&[t.title,t.project,t.pic,t.note,JSON.stringify(t.subs||[])].join(' ').toLowerCase().includes(q));
 let doneQ=($('doneSearch')?.value||'').toLowerCase();let done=tasks.filter(t=>t.status==='Done'&&[t.title,t.project,t.pic,t.note,JSON.stringify(t.subs||[])].join(' ').toLowerCase().includes(doneQ));let active=matches.filter(t=>matchesDeadline(t,deadlineFilter));
 active.sort((a,b)=>$('sortTasks')?.value==='title'?a.title.localeCompare(b.title,'id'):(a.due||'9999').localeCompare(b.due||'9999'));
 if($('resultSummary'))$('resultSummary').textContent=active.length+' task ditampilkan · '+tasks.filter(t=>t.status!=='Done').length+' task aktif';
 const card=t=>renderTaskCard(t);
 const visibleByFolder=folders.map(folder=>({key:folder.id,name:folder.name,tasks:active.filter(t=>t.folderId===folder.id)})).filter(g=>g.tasks.length);
 const unassigned=active.filter(t=>!t.folderId||!folders.some(f=>f.id===t.folderId));
 if(unassigned.length)visibleByFolder.push({key:'__unassigned__',name:'Tanpa Folder',tasks:unassigned});
 const isSearching = !!q || f !== 'all' || deadlineFilter!=='all';
 $('list').innerHTML=visibleByFolder.length?visibleByFolder.map(group=>{
   const folderKey='folder::'+group.key,folderCollapsed=!expandedProgressGroups.has(folderKey)&&!isSearching;
   const projects={};group.tasks.forEach(t=>{const name=t.project||'Tanpa project';(projects[name]??=[]).push(t)});
   const children=Object.entries(projects).map(([name,projectTasks])=>{
     const projectKey=folderKey+'::project::'+name,projectCollapsed=!expandedProgressGroups.has(projectKey)&&!isSearching;
     return `<div class="progress-project" id="progress-project-${encodeURIComponent(group.key)}-${encodeURIComponent(name).replace(/'/g,'%27')}">${groupButton(projectKey,esc(name),projectTasks.length+' task','progress-project',projectCollapsed)}${projectCollapsed?'':`<div class="progress-project-body">${projectTasks.map(card).join('')}</div>`}</div>`;
   }).join('');
   return `<section class="progress-folder" id="progress-folder-${encodeURIComponent(group.key)}">${groupButton(folderKey,`Folder: ${esc(group.name)}`,group.tasks.length+' task','progress-folder',folderCollapsed)}${folderCollapsed?'':`<div class="progress-folder-body">${children}</div>`}</section>`;
 }).join(''):'<div class="empty"><strong>Tidak ada task yang cocok</strong>Coba kata kunci lain atau reset filter.<br><button type="button" onclick="clearTaskFilters()">Reset filter</button> <button type="button" class="blue" onclick="startNewTask()">＋ Tambah task</button></div>';
 $('doneCount').textContent=tasks.filter(t=>t.status==='Done').length+' task';
 $('navDoneCount').textContent=tasks.filter(t=>t.status==='Done').length;
 $('doneList').innerHTML=done.length?done.map(card).join(''):'<div class="empty">Belum ada pekerjaan berstatus Done.</div>';
}
function openProgressForFolder(folderId){
 if(folderId==='__none__')folderId='__unassigned__';
 showView('progressView');
 $('search').value='';$('filter').value='all';
 const folderKey='folder::'+folderId;
 expandedProgressGroups.add(folderKey);
 render();
 const target=$('progress-folder-'+encodeURIComponent(folderId));
 if(target){target.scrollIntoView({behavior:'smooth',block:'start'});target.classList.add('dashboard-target-highlight');setTimeout(()=>target.classList.remove('dashboard-target-highlight'),1800)}
}
function openProgressForProject(folderId,projectName,isDone=false){
 if(isDone){showView('doneView');$('doneSearch').value=projectName;render();const target=$('doneList');if(target){target.scrollIntoView({behavior:'smooth',block:'start'});target.classList.add('dashboard-target-highlight');setTimeout(()=>target.classList.remove('dashboard-target-highlight'),1800)}return}
 if(folderId==='__none__')folderId='__unassigned__';
 showView('progressView');
 const folderKey='folder::'+folderId,projectKey=folderKey+'::project::'+projectName;
 expandedProgressGroups.add(folderKey);expandedProgressGroups.add(projectKey);
 $('search').value='';$('filter').value='all';render();
 const target=$('progress-project-'+encodeURIComponent(folderId)+'-'+encodeURIComponent(projectName));
 if(target){target.scrollIntoView({behavior:'smooth',block:'start'});target.classList.add('dashboard-target-highlight');setTimeout(()=>target.classList.remove('dashboard-target-highlight'),1800)}
}
function reopenTask(id){let t=tasks.find(x=>x.id===id);if(!t)return;t.status='In Progress';t.note=((t.note||'').trim()+'\n['+stamp()+'] Pekerjaan dibuka kembali untuk revisi/tambahan.').trim();t.updated=stamp();persist()}
function reviseTask(id){let t=tasks.find(x=>x.id===id);if(!t)return;edit(id);$('status').value='In Progress';$('note').value=((t.note||'').trim()+'\n['+stamp()+'] Revisi/tambahan pekerjaan: ').trim();showView('inputView');$('note').focus()}
function taskPct(t){
 if(t.status==='Done')return 100;
 const all=[];const walk=nodes=>(nodes||[]).forEach(n=>{all.push(n);walk(n.children)});walk(t.subs||[]);
 if(all.length)return Math.round(all.filter(n=>n.done).length/all.length*100);
 return t.status==='In Progress'?50:t.status==='Review'?85:0;
}
function documentRows(){
 const rows=[];
 const folderNames=new Map(folders.map(f=>[f.id,f.name]));
 function walk(task,node,parents){
  const path=[...parents,{id:node.id,name:node.title||'Tanpa nama'}];
  for(const file of node.attachments||[])rows.push({taskId:task.id,nodeId:node===task?'':node.id,file,taskStatus:task.status,project:task.project||'Tanpa proyek',owner:node.title,path,folderId:folderNames.has(task.folderId)?task.folderId:'',folder:folderNames.get(task.folderId)||'Tanpa folder'});
  for(const child of (node===task?node.subs:node.children)||[])walk(task,child,path);
 }
 tasks.forEach(task=>walk(task,task,[]));
 return rows;
}
function openRegister(purpose){
 $('docQuery').value='';$('docFilter').value=purpose;showView('registerView');
}
let registerMode='list';
try{const saved=localStorage.getItem('imxRegisterMode');if(['list','icons','large'].includes(saved))registerMode=saved}catch{}

$('registerModes').onclick=e=>{
 const button=e.target.closest('[data-mode]');if(!button)return;
 registerMode=button.dataset.mode;
 try{localStorage.setItem('imxRegisterMode',registerMode)}catch{}
 renderRegister();
};
function registerFile(row){
 const f=row.file;
 const type=f.kind==='link'?'LINK':(f.name.match(/\.([a-z0-9]{1,8})$/i)?.[1]||'FILE').toUpperCase();
 const detail=row.path.slice(1);
 const location=detail.length?detail.map(part=>esc(part.name)).join(' <span aria-hidden="true">›</span> '):'Langsung pada pekerjaan utama';
 return `<button type="button" class="reg-file" data-attachments-task="${esc(row.taskId)}" data-attachments-node="${esc(row.nodeId)}" data-register-file="${esc(f.id)}" title="Buka lampiran · ${esc(f.name)}"><span class="reg-type" aria-hidden="true">${esc(type)}</span><span class="reg-file-info"><strong>${esc(f.name)}</strong><span class="reg-position"><b>Lokasi unggah</b>${location}</span></span><small>${esc(purposeLabel(f.purpose))}</small></button>`;
}
function registerWorkGroups(rows){
 const groups=new Map();
 for(const row of rows){
  if(!groups.has(row.taskId))groups.set(row.taskId,[]);
  groups.get(row.taskId).push(row);
 }
 return [...groups.values()].sort(([a],[b])=>a.folder.localeCompare(b.folder,'id')||a.project.localeCompare(b.project,'id')||a.path[0].name.localeCompare(b.path[0].name,'id'));
}
function registerSection(files){
 const work=files[0],status={Open:'Belum dimulai','In Progress':'Dalam proses',Review:'Dalam review',Done:'Selesai'}[work.taskStatus]||'';
 const sorted=[...files].sort((a,b)=>a.path.slice(1).map(p=>p.name).join('/').localeCompare(b.path.slice(1).map(p=>p.name).join('/'),'id')||a.file.name.localeCompare(b.file.name,'id'));
 return `<section class="reg-section reg-work"><div class="reg-work-head"><div><div class="reg-context"><span>Folder <b>${esc(work.folder)}</b></span><span>Proyek <b>${esc(work.project)}</b></span></div><div class="reg-caption">Pekerjaan utama</div><h3>${esc(work.path[0].name)}</h3><div class="reg-work-status">${esc(status)} · ${files.length} dokumen</div></div><button type="button" onclick="edit(${jsArg(work.taskId)})">Buka pekerjaan ↗</button></div><div class="reg-files">${sorted.map(registerFile).join('')}</div></section>`;
}
function renderRegister(){
 const q=$('docQuery').value.trim().toLowerCase(),purpose=$('docFilter').value;
 $('registerModes').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===registerMode)));
 const rows=documentRows().filter(r=>(!purpose||r.file.purpose===purpose)&&[r.file.name,r.folder,r.project,...r.path.map(p=>p.name)].join(' ').toLowerCase().includes(q));
 const target=$('registerResult');
 if(!rows.length){
  target.innerHTML=q||purpose?'<div class="empty"><strong>Tidak ada dokumen yang cocok.</strong><button onclick="openRegister(&quot;&quot;)">Reset filter</button></div>':'<div class="empty"><strong>Belum ada dokumen.</strong>Buka tugas atau subtugas, lalu pilih Lampiran untuk menambahkan file atau tautan.<br><button type="button" onclick="openStatusList(&quot;all&quot;)">Buka pekerjaan</button></div>';
  return;
 }
 const groups=registerWorkGroups(rows);
 target.innerHTML=`<div class="register-total">${rows.length} dokumen · ${groups.length} pekerjaan</div><div class="reg-tree" data-layout="${registerMode}">${groups.map(registerSection).join('')}</div>`;
}
$('docFilter').insertAdjacentHTML('beforeend',DOCUMENT_PURPOSES.map(p=>`<option value="${p}">${purposeLabel(p)}</option>`).join(''));
$('docFilter').onchange=renderRegister;$('docQuery').oninput=renderRegister;
function renderDashboard(){
 const docs=documentRows();
 $('issueCounts').innerHTML=DOCUMENT_PURPOSES.map(p=>`<button type="button" onclick="openRegister(${jsArg(p)})"><span>${p}</span><strong>${docs.filter(r=>r.file.purpose===p).length}</strong></button>`).join('');

 const total=tasks.length,done=tasks.filter(t=>t.status==='Done').length,open=tasks.filter(t=>t.status==='Open').length,doing=tasks.filter(t=>t.status==='In Progress'||t.status==='Review').length;
 $('statTotal').textContent=total-done;$('statOpen').textContent=open;$('statDoing').textContent=doing;$('statDone').textContent=done;
 const pct=total?Math.round(tasks.reduce((a,t)=>a+taskPct(t),0)/total):0;
 $('overallPct').textContent=pct+'%';$('overallDonut').style.setProperty('--angle',(pct*3.6)+'deg');$('overallDescription').textContent=total?`${pct}% rata-rata progress dari ${total} task. ${done} selesai dan ${total-done} belum selesai.`:'Belum ada task untuk dihitung.';
 const progressOf=arr=>arr.length?Math.round(arr.reduce((a,t)=>a+taskPct(t),0)/arr.length):0;
 const folderGroups=folders.map(f=>({id:f.id,name:f.name,description:f.description||'',arr:tasks.filter(t=>t.folderId===f.id)}));
 const unassigned=tasks.filter(t=>!t.folderId||!folders.some(f=>f.id===t.folderId));
 if(unassigned.length)folderGroups.push({id:'__none__',name:'Tanpa Folder',description:'Task yang belum dimasukkan ke folder',arr:unassigned});
 $('dashboardFolderCount').textContent=folderGroups.length+' folder';
 $('folderDashboard').innerHTML=folderGroups.length?folderGroups.map(folder=>{
   const arr=folder.arr,p=progressOf(arr),projectMap={};arr.forEach(t=>{const key=t.project||'Tanpa project';(projectMap[key]??=[]).push(t)});const projects=Object.entries(projectMap).sort((a,b)=>a[0].localeCompare(b[0]));
   const doneTasks=arr.filter(t=>t.status==='Done').length;
   const projectRows=projects.length?projects.map(([name,items])=>{const pp=progressOf(items),allDone=items.every(t=>t.status==='Done');return `<button type="button" class="dash-project-row" onclick="openProgressForProject(decodeURIComponent('${encodeURIComponent(folder.id).replace(/'/g,'%27')}'),decodeURIComponent('${encodeURIComponent(name).replace(/'/g,'%27')}'),${allDone})"><span class="dash-project-name"><span class="dash-project-marker"></span><span>${esc(name)}</span></span><span class="dash-project-progress"><span class="dash-project-track"><i style="width:${pp}%"></i></span><strong>${pp}%</strong></span><span class="dash-project-meta">${items.length} task · ${items.filter(t=>t.status==='Done').length} selesai</span><span class="dash-row-chevron">›</span></button>`}).join(''):'<div class="dash-folder-empty">Belum ada project di folder ini.</div>';
   return `<article class="dash-folder-card"><button type="button" class="dash-folder-heading" onclick="openProgressForFolder(decodeURIComponent('${encodeURIComponent(folder.id).replace(/'/g,'%27')}'))"><span class="dash-folder-icon">▤</span><span class="dash-folder-title-wrap"><strong>${esc(folder.name)}</strong><small>${esc(folder.description||'Folder pekerjaan')}</small></span><span class="dash-folder-open">Lihat progress <b>↗</b></span></button><div class="dash-folder-summary"><div class="dash-folder-donut" role="img" aria-label="Progress folder ${esc(folder.name)} ${p}%" style="--folder-angle:${p*3.6}deg"><strong>${p}%</strong></div><div class="dash-folder-bar-wrap"><div class="dash-folder-stats"><span>${arr.length} task</span><span>${projects.length} project</span><span>${doneTasks} selesai</span></div></div></div><div class="dash-project-list">${projectRows}</div></article>`;
 }).join(''):'<div class="empty">Belum ada folder untuk ditampilkan.</div>';
 let attention=tasks.filter(t=>t.status!=='Done').sort((a,b)=>(a.due||'9999').localeCompare(b.due||'9999')).slice(0,4);
 $('attentionCount').textContent=attention.length+' task';
 $('attentionList').innerHTML=attention.length?attention.map(t=>{const folderName=folders.find(f=>f.id===t.folderId)?.name||'Tanpa folder';const due=t.due?new Date(t.due+'T00:00:00').toLocaleDateString('id-ID',{day:'numeric',month:'short',year:'numeric'}):'Tanpa deadline';return `<div class="dash-attention-item"><div class="dash-attention-dot"></div><div class="grow"><strong>${esc(t.title)}</strong><div class="dash-attention-meta">${esc(t.project||'Tanpa project')} · ${esc(folderName)}</div><div class="dash-attention-meta">PIC: ${esc(t.pic||'Belum ditentukan')} · <span class="${t.due && t.due<localDate()?'due-late':''}">${dueLabel(t)}</span></div></div><span class="tag status-tag status-${esc(t.status.toLowerCase().replace(/\s+/g,'-'))}">${esc(t.status)}</span><button type="button" class="dash-edit-task" aria-label="Edit ${esc(t.title)}" onclick="edit(${jsArg(t.id)});showView('inputView')">Edit</button></div>`}).join(''):'<div class="dash-no-attention">Tidak ada task aktif yang memerlukan perhatian.</div>';
}
function renderNotes(){if(!$('notesList'))return;const q=($('noteSearch').value||'').trim().toLowerCase(),filter=$('noteFolderFilter').value;const list=notes.filter(n=>(filter==='all'||(n.folderId||'')===filter)&&[n.title,n.body,n.project,folders.find(f=>f.id===n.folderId)?.name].join(' ').toLowerCase().includes(q)).sort((a,b)=>(b.updatedAt||'').localeCompare(a.updatedAt||''));$('notesCount').textContent=notes.length+' catatan';$('navNotesCount').textContent=notes.length;$('notesList').innerHTML=list.length?list.map(n=>`<article class="note-card"><div class="note-card-head"><div class="grow"><h3>${esc(n.title)}</h3><div class="note-meta">${esc(folders.find(f=>f.id===n.folderId)?.name||'Umum')} · ${n.project?esc(n.project)+' · ':''}Diperbarui ${esc(n.updatedAt||'—')}</div></div></div><div class="note-body">${esc(n.body)}</div><div class="actions"><button type="button" class="small" onclick="editNote(${jsArg(n.id)})">Edit</button><button type="button" class="small" onclick="deleteNote(${jsArg(n.id)})">Hapus</button></div></article>`).join(''):'<div class="empty">Belum ada catatan yang cocok. Tambahkan catatan pertama Anda di atas.</div>'}
function editNote(id){const n=notes.find(x=>x.id===id);if(!n)return;showView('inputView');$('inputNoteSection').open=true;$('inputNoteId').value=n.id;$('inputNoteTitle').value=n.title;$('inputNoteFolder').value=n.folderId||'';$('inputNoteProject').value=n.project||'';$('inputNoteBody').value=n.body;$('inputNoteForm').querySelector('button[type=submit]').textContent='Simpan Perubahan';$('inputNoteForm').scrollIntoView({behavior:'smooth',block:'start'});$('inputNoteTitle').focus()}
function resetInputNoteForm(){if(!$('inputNoteForm'))return;$('inputNoteForm').reset();$('inputNoteId').value='';$('inputNoteForm').querySelector('button[type=submit]').textContent='＋ Simpan Note';refreshNoteFolderSelect()}
function deleteNote(id){const n=notes.find(x=>x.id===id);if(!n||!confirm(`Hapus catatan "${n.title}"?`))return;notes=notes.filter(x=>x.id!==id);persistNotes()}
$('noteSearch').oninput=renderNotes;$('noteFolderFilter').onchange=renderNotes;
$('inputNoteForm').onsubmit=e=>{e.preventDefault();if(!$('inputNoteTitle').value.trim()||!$('inputNoteBody').value.trim()){toast('Judul dan isi catatan wajib diisi.');return}const id=$('inputNoteId').value||uid(),old=notes.find(n=>n.id===id);const item={id,title:$('inputNoteTitle').value.trim(),folderId:$('inputNoteFolder').value,project:$('inputNoteProject').value.trim(),body:$('inputNoteBody').value.trim(),createdAt:old?.createdAt||stamp(),updatedAt:stamp()};if(old)notes=notes.map(n=>n.id===id?item:n);else notes.unshift(item);persistNotes();resetInputNoteForm();$('inputNoteSection').open=false;showView('notesView');toast('Catatan berhasil disimpan');};$('clearInputNote').onclick=resetInputNoteForm;
function resetFolderForm(){ $('folderForm').reset();$('folderId').value='';$('saveFolderBtn').textContent='＋ Tambah Folder';$('cancelFolderEdit').classList.add('hidden') }
function renderFolders(){if(!$('folderList'))return;$('folderCount').textContent=folders.length+' folder';const html=folders.length?folders.map(f=>`<div class="folderitem"><div class="grow"><div class="foldername">${esc(f.name)}</div><div class="meta">${esc(f.description||'Tanpa keterangan')} · ${tasks.filter(t=>t.folderId===f.id).length} task</div></div><div class="actions" style="margin-top:0"><button type="button" class="small" onclick="editFolder(${jsArg(f.id)})">Edit</button><button type="button" class="small" onclick="deleteFolder(${jsArg(f.id)})">Hapus</button></div></div>`).join(''):'<div class="empty">Belum ada folder. Tambahkan folder pertama Anda.</div>'; $('folderList').innerHTML=html; if($('inputFolderList'))$('inputFolderList').innerHTML=html}
function editFolder(id){const f=folders.find(x=>x.id===id);if(!f)return;showView('inputView');if($('inputFolderSection'))$('inputFolderSection').open=true;$('folderId').value=f.id;$('folderName').value=f.name;$('folderDescription').value=f.description||'';$('saveFolderBtn').textContent='Simpan Perubahan';$('cancelFolderEdit').classList.remove('hidden');$('folderForm').scrollIntoView({behavior:'smooth',block:'start'})}
function deleteFolder(id){const f=folders.find(x=>x.id===id);if(!f)return;if(!confirm(`Hapus folder "${f.name}"? Task di dalamnya tidak dihapus, tetapi akan menjadi Tanpa folder.`))return;tasks.forEach(t=>{if(t.folderId===id)t.folderId=''});projectRecords.forEach(p=>{if(p.folderId===id)p.folderId=''});localStorage.setItem('imxProjects',JSON.stringify(projectRecords));folders=folders.filter(x=>x.id!==id);persist();resetFolderForm()}
$('folderForm').onsubmit=e=>{e.preventDefault();const id=$('folderId').value,name=$('folderName').value.trim(),description=$('folderDescription').value.trim();if(!name)return;if(folders.some(f=>f.name.toLowerCase()===name.toLowerCase()&&f.id!==id)){alert('Nama folder sudah ada. Gunakan nama yang berbeda.');return}if(id){folders=folders.map(f=>f.id===id?{...f,name,description}:f)}else{folders.push({id:uid(),name,description})}persist();resetFolderForm();toast('Folder berhasil disimpan')};
$('cancelFolderEdit').onclick=resetFolderForm;
function setMenu(open){$('mainNav').classList.toggle('menu-open',open);$('menuSwitch').setAttribute('aria-expanded',String(open))}
$('menuSwitch').onclick=()=>setMenu($('menuSwitch').getAttribute('aria-expanded')!=='true');
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('mainNav').classList.contains('menu-open')){setMenu(false);$('menuSwitch').focus()}});
function openStatusList(status){if(status==='Done'){$('doneSearch').value='';showView('doneView')}else{clearTaskFilters();$('filter').value=status;showView('progressView');expandAllProgress()}}
function showView(id){setMenu(false);if(!$(id)?.classList.contains('active'))window.scrollTo(0,0);if($('pageName'))$('pageName').textContent=({registerView:'Register dokumen',dashboardView:'Dashboard',inputView:'Tambah & kelola',progressView:'Pekerjaan',notesView:'Catatan',doneView:'Selesai',foldersView:'Folder',projectsView:'Project Tracking',ganttView:'Gantt Chart'})[id]||'Workspace';document.querySelectorAll('.navbtn').forEach(b=>{if(b.dataset.view===id)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')});document.querySelectorAll('.view').forEach(v=>v.classList.toggle('active',v.id===id));document.querySelectorAll('.navbtn').forEach(b=>b.classList.toggle('active',b.dataset.view===id));if(id==='inputView')syncTaskProjectTarget();if(id==='dashboardView')renderDashboard();if(id==='progressView'||id==='doneView')render();if(id==='foldersView')renderFolders();if(id==='notesView')renderNotes();if(id==='projectsView')renderProjects();if(id==='ganttView')renderGantt();if(id==='registerView')renderRegister()}
document.querySelectorAll('.navbtn').forEach(b=>b.addEventListener('click',()=>showView(b.dataset.view)));
$('addSub').onclick=()=>addTreeNode([]);
$('addLevel').onclick=()=>{const count=Math.max(2,Math.min(20,Number($('levelCount').value)||3));if(count>=20){alert('Maksimal 20 level subtask.');return}levelNames.push(`Subtask level ${levelNames.length}`);$('levelCount').value=levelNames.length;renderLevelNames()};
$('levelCount').onchange=()=>{const required=Math.max(2,treeDepth(subs)+1);if(Number($('levelCount').value)<required){$('levelCount').value=levelNames.length;toast('Masih ada detail di level '+required+'. Hapus atau pindahkan detail tersebut terlebih dahulu.');return}const count=Math.max(2,Math.min(20,Number($('levelCount').value)||3));levelNames=levelNames.slice(0,count);while(levelNames.length<count)levelNames.push(`Subtask level ${levelNames.length}`);renderLevelNames()};
function invalidSchedule(node){
 if([node.start,node.due].some(d=>d&&dateNumber(d)===null))return node.title+' · Gunakan tanggal antara tahun 1900–2200.';
 if(node.start&&node.due&&node.start>node.due)return node.title+' · Deadline harus sama dengan atau setelah tanggal mulai.';
 for(const child of node.children||[]){const error=invalidSchedule(child);if(error)return error}
 return '';
}
$('form').onsubmit=e=>{e.preventDefault();if(!$('title').value.trim()){formError('Nama task wajib diisi.');$('title').focus();return}if(hasBlankNode(subs)){formError('Lengkapi nama setiap detail atau hapus baris yang tidak digunakan.');return} const scheduleError=invalidSchedule({title:$('title').value,start:$('taskStart').value,due:$('due').value,children:subs});if(scheduleError){formError(scheduleError);return} $('formError').classList.add('hidden');let id=$('id').value||uid(),old=tasks.find(t=>t.id===id);let t={...(old||{}),id,title:$('title').value.trim(),project:$('project').value.trim(),folderId:$('folder').value,pic:$('pic').value.trim(),start:$('taskStart').value,due:$('due').value,status:$('status').value,note:$('note').value.trim(),updated:stamp(),attachments:editorDocuments.get(null)??old?.attachments??[],levelNames:levelNames.slice(),subs:mergeNodeAttachments(subs,old?.subs||[]).map(s=>normalizeNode(s))};if(old)tasks=tasks.map(x=>x.id===id?t:x);else tasks.unshift(t);persist();discardDraft();reset();clearTaskFilters();showView('progressView');expandAllProgress();toast('Task berhasil disimpan')};
$('clear').onclick=()=>{if(($('title').value||subs.length)&&!confirm('Bersihkan form dan draft task ini?'))return;discardDraft();reset()};$('delete').onclick=()=>{let id=$('id').value;if(id&&confirm('Hapus task dan semua subtask?')){tasks=tasks.filter(t=>t.id!==id);persist();reset()}};
$('search').oninput=render;$('filter').onchange=render;$('doneSearch').oninput=render;
$('import').onclick=()=>$('file').click();$('file').onchange=async e=>{try{if(!e.target.files?.[0])return;let d=JSON.parse(await e.target.files[0].text());validateWorkspaceImport(d);const validArray=Array.isArray(d),validBackup=d&&typeof d==='object'&&Array.isArray(d.tasks);if(!validArray&&!validBackup)throw Error('Format tidak sesuai. Gunakan backup JSON Infimech.');if(confirm('Import akan mengganti task'+(validBackup?', folder, notes, dan project tracking':' dan project tracking')+' yang ada sekarang. Lanjutkan?')){await restoreAttachmentBackup(d);tasks=validArray?d:d.tasks;if(validBackup){if(Array.isArray(d.folders))folders=d.folders;if(Array.isArray(d.notes))notes=d.notes;projectRecords=Array.isArray(d.projects)?d.projects:[]}else{projectRecords=[]}localStorage.setItem('imxProjects',JSON.stringify(projectRecords));selectedProjectKey=null;tasks=tasks.map(t=>normalizeTaskTree(t));persist();persistNotes();reset()}}catch(err){alert('Import gagal: '+err.message)}e.target.value=''};
try{tasks=JSON.parse(localStorage.getItem('imxSimpleTasks'))||seed}catch(e){tasks=seed}try{folders=JSON.parse(localStorage.getItem('imxTaskFolders'))||defaultFolders}catch(e){folders=defaultFolders}try{notes=JSON.parse(localStorage.getItem('imxSimpleNotes'))||[]}catch(e){notes=[]}tasks=tasks.map(t=>({...normalizeTaskTree(t),folderId:t.folderId||''}));refreshFolderSelect();render();reset();renderDashboard();renderFolders();renderNotes();

function toast(message){const el=$('toast');el.textContent='✓ '+message;el.classList.add('visible');clearTimeout(window.toastTimer);window.toastTimer=setTimeout(()=>el.classList.remove('visible'),3000)}
document.querySelectorAll('.field').forEach(field=>{const label=field.querySelector('label'),input=field.querySelector('input,select,textarea');if(label&&input?.id)label.htmlFor=input.id});
if(!localStorage.getItem('imxSimpleTasks'))$('demoNotice').classList.remove('hidden');
$('todayLabel').textContent=new Date().toLocaleDateString('id-ID',{weekday:'long',day:'numeric',month:'long',year:'numeric'});
document.querySelector('[data-view="dashboardView"]').setAttribute('aria-current','page');

function localDate(date=new Date()){return date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0')+'-'+String(date.getDate()).padStart(2,'0')}
function matchesDeadline(t,filter){const today=localDate();const end=new Date();end.setDate(end.getDate()+7);if(filter==='late')return !!t.due&&t.due<today;if(filter==='today')return t.due===today;if(filter==='week')return !!t.due&&t.due>today&&t.due<=localDate(end);return true}
function countNodes(nodes){return (nodes||[]).reduce((a,n)=>a+1+countNodes(n.children),0)}
function treeDepth(nodes){return (nodes||[]).length?1+Math.max(...nodes.map(n=>treeDepth(n.children))):0}
function hasBlankNode(nodes){return (nodes||[]).some(n=>!n.title.trim()||hasBlankNode(n.children))}
function dueLabel(t){if(!t.due)return 'Tanpa deadline';const label=new Date(t.due+'T00:00:00').toLocaleDateString('id-ID',{day:'numeric',month:'short',year:'numeric'});return esc((t.status!=='Done'&&t.due<localDate()?'Terlambat · ':t.due===localDate()?'Hari ini · ':'Deadline · ')+label)}
function clearTaskFilters(){deadlineFilter='all';$('sortTasks').value='due';$('search').value='';$('filter').value='all';document.querySelectorAll('[data-due]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.due==='all'));render()}
function focusInputSection(section,field){showView('inputView');['inputProjectSection','inputFolderSection','inputNoteSection'].forEach(id=>$(id).open=id===section);$(section).scrollIntoView({behavior:'smooth',block:'start'});$(field).focus({preventScroll:true})}
function startNewTask(){if($('title').value.trim()||subs.length){writeDraft();$('draftNotice').classList.remove('hidden')}reset();focusInputSection('inputProjectSection','title')}
function formError(message){$('formError').textContent=message;$('formError').classList.remove('hidden')}
function writeDraft(){if(draftPaused)return;try{if(!$('title').value.trim()&&!subs.length&&!editorDocuments.size)return;const fields={};['id','title','project','folder','pic','taskStart','due','status','note'].forEach(id=>fields[id]=$(id).value);localStorage.setItem('imxTaskDraft',JSON.stringify({fields,subs,levelNames,documents:[...editorDocuments],savedAt:stamp()}));$('draftStatus').textContent='Draft tersimpan · '+new Date().toLocaleTimeString('id-ID',{hour:'2-digit',minute:'2-digit'});}catch(e){$('draftStatus').textContent='Draft belum tersimpan. Periksa ruang penyimpanan browser.'}}
function scheduleDraft(){clearTimeout(draftTimer);draftTimer=setTimeout(writeDraft,500)}
function discardDraft(){clearTimeout(draftTimer);try{localStorage.removeItem('imxTaskDraft')}catch(e){}$('draftNotice').classList.add('hidden');$('draftStatus').textContent='Siap membuat task.'}
function restoreDraft(){try{const d=JSON.parse(localStorage.getItem('imxTaskDraft'));if(!d||!d.fields)return;draftPaused=true;$('taskStart').value=tasks.find(t=>t.id===d.fields.id)?.start||'';editorDocuments=new Map(d.documents||[]);Object.entries(d.fields).forEach(([id,v])=>{if($(id))$(id).value=v});subs=(d.subs||[]).map(n=>normalizeNode(n));levelNames=d.levelNames||DEFAULT_LEVEL_NAMES.slice(0,3);$('levelCount').value=levelNames.length;renderLevelNames();$('formTitle').textContent=d.fields.id?'Edit Task':'Tambah Task';$('delete').classList.toggle('hidden',!d.fields.id);$('draftNotice').classList.add('hidden');$('draftStatus').textContent='Draft dipulihkan.';draftPaused=false;toast('Draft dipulihkan');}catch(e){draftPaused=false;toast('Draft tidak dapat dibaca.')}}
let undoAction=null;
function offerUndo(message,action){undoAction=action;$('undoMessage').textContent=message;$('undoBanner').classList.remove('hidden')}
function performUndo(){if(undoAction){undoAction();undoAction=null;$('undoBanner').classList.add('hidden');toast('Perubahan dibatalkan')}}
function changeTaskStatus(id,status){const task=tasks.find(t=>t.id===id);if(!task)return;const previous={status:task.status,updated:task.updated};task.status=status;task.updated=stamp();persist();offerUndo('Status diubah menjadi '+status,()=>{const current=tasks.find(t=>t.id===id);if(current){Object.assign(current,previous);persist()}})}
// Keep status checkbox behavior, adding a reversible action.
const originalToggleTask=toggleTask;
toggleTask=function(id,done){const t=tasks.find(t=>t.id===id);if(!t)return;const previous={status:t.status,note:t.note,updated:t.updated};originalToggleTask(id,done);offerUndo(done?'Task dipindahkan ke Selesai.':'Task dikembalikan ke Pekerjaan.',()=>{const current=tasks.find(t=>t.id===id);if(current){Object.assign(current,previous);persist()}})};
$('delete').onclick=()=>{const id=$('id').value,index=tasks.findIndex(t=>t.id===id);if(index<0||!confirm('Hapus task beserta seluruh detailnya?'))return;const removed=tasks[index];tasks.splice(index,1);persist();discardDraft();reset();showView('progressView');offerUndo('Task dihapus.',()=>{if(!tasks.some(t=>t.id===removed.id)){tasks.splice(Math.min(index,tasks.length),0,removed);persist()}})};
const originalRemoveTreeNode=removeTreeNode;
removeTreeNode=function(path){const node=getNodeAt(path);if(!node)return;if((node.title||node.children?.length)&&!confirm('Hapus detail ini beserta detail turunannya?'))return;originalRemoveTreeNode(path);scheduleDraft()};
document.querySelectorAll('[data-due]').forEach(button=>button.onclick=()=>{deadlineFilter=button.dataset.due;document.querySelectorAll('[data-due]').forEach(b=>b.setAttribute('aria-pressed',b===button));render()});
$('sortTasks').onchange=render;
$('form').addEventListener('input',scheduleDraft);
$('form').addEventListener('change',scheduleDraft);
$('form').addEventListener('click',e=>{if(e.target.closest('#addSub,#addLevel,.tree-editor-actions'))scheduleDraft()});
document.addEventListener('keydown',e=>{if(e.altKey&&e.key.toLowerCase()==='n'){e.preventDefault();startNewTask()}if(e.altKey&&e.key.toLowerCase()==='f'){e.preventDefault();showView('progressView');$('search').focus()}});
try{if(localStorage.getItem('imxTaskDraft'))$('draftNotice').classList.remove('hidden')}catch(e){}
document.querySelector('.dash-cta').onclick=startNewTask;
// Reset filtering when following dashboard project links.
const oldOpenFolder=openProgressForFolder,oldOpenProject=openProgressForProject;
openProgressForFolder=function(id){clearTaskFilters();oldOpenFolder(id)};
openProgressForProject=function(id,name,done){clearTaskFilters();oldOpenProject(id,name,done)};
render();

function projectKey(folderId,name){return JSON.stringify([folderId||'',String(name||'').trim()])}
function taskDeadlines(node){
 return [node.due,...(node.subs||node.children||[]).flatMap(taskDeadlines)].filter(Boolean);
}
function syncTaskProjectTarget(){
 const name=$('project').value.trim(),key=projectKey($('folder').value,name);
 const project=name&&collectProjects().find(p=>p.key===key);
 $('taskProjectTarget').textContent=project?.deadline?projectDate(project.deadline)+(project.due?'':' · dari jadwal tugas'):'Belum ditentukan';
}
function editTaskProjectTarget(){
 const name=$('project').value.trim(),folder=$('folder').value,key=projectKey(folder,name);
 const existing=collectProjects().find(p=>p.key===key);
 openProjectEditor(existing?key:null);
 if(!existing){$('projectName').value=name;$('projectFolder').value=folder}
 $('projectDue').focus();
}
$('project').addEventListener('input',syncTaskProjectTarget);
$('folder').addEventListener('change',syncTaskProjectTarget);
function collectProjects(){const map=new Map();projectRecords.forEach(p=>map.set(projectKey(p.folderId,p.name),{...p,items:[],managed:true}));tasks.forEach(t=>{if(!String(t.project||'').trim())return;const key=projectKey(t.folderId,t.project);if(!map.has(key))map.set(key,{name:t.project.trim(),folderId:t.folderId||'',items:[],milestones:[],managed:false});map.get(key).items.push(t)});return [...map.entries()].map(([key,p])=>{const count=p.items.length,done=p.items.filter(t=>t.status==='Done').length;const pct=count?Math.round(p.items.reduce((a,t)=>a+taskPct(t),0)/count):0;const taskDates=p.items.flatMap(taskDeadlines).sort();const deadline=p.due||taskDates.at(-1)||'';const lateTasks=p.items.filter(t=>t.status!=='Done'&&t.due&&t.due<localDate()).length;const state=count&&done===count?'Selesai':(deadline&&deadline<localDate())||lateTasks?'Terlambat':p.items.some(t=>t.status!=='Open')?'Berjalan':'Belum dimulai';return {...p,stage:PROJECT_STAGES.includes(p.stage)?p.stage:'Preparation',key,count,done,pct,deadline,lateTasks,state}}).sort((a,b)=>(a.deadline||'9999').localeCompare(b.deadline||'9999')||a.name.localeCompare(b.name))}
function projectCommand(action,key){return `data-project-action="${action}" data-project-key="${esc(key)}"`}
function projectDate(value){return value?new Date(value+'T00:00:00').toLocaleDateString('id-ID',{day:'numeric',month:'short',year:'numeric'}):'Belum ditentukan'}
function renderProjects(){if(!$('projectGrid'))return;const all=collectProjects(),query=$('projectSearch').value.trim().toLowerCase(),state=$('projectStateFilter').value;const visible=all.filter(p=>(state==='all'||p.state===state)&&[p.name,p.client,p.owner,...p.items.map(t=>t.pic)].join(' ').toLowerCase().includes(query));$('projectStats').innerHTML=[['Total project',all.length],['Belum selesai',all.filter(p=>p.state!=='Selesai').length],['Perlu perhatian',all.filter(p=>p.state==='Terlambat').length],['Selesai',all.filter(p=>p.state==='Selesai').length]].map(([label,value])=>`<div class="stat"><small>${label}</small><strong>${value}</strong></div>`).join('');$('projectResults').textContent=visible.length+' dari '+all.length+' project ditampilkan';$('projectSuggestions').innerHTML=[...new Set(all.map(p=>p.name))].map(name=>`<option value="${esc(name)}"></option>`).join('');$('projectGrid').innerHTML=visible.length?visible.map(p=>`<article class="project-card"><div class="project-card-top"><span class="project-count-label">${esc(folders.find(f=>f.id===p.folderId)?.name||'Tanpa folder')}</span><span class="project-state ${p.state==='Terlambat'?'late':p.state==='Selesai'?'done':''}">${p.state}</span></div><h3>${esc(p.name)}</h3>${renderProjectStages(p,true)}<p>${esc(p.client||'Klien belum ditentukan')} · Prioritas ${esc(p.priority||'Normal')}</p><div class="project-summary"><span>${p.done}/${p.count} task selesai</span><strong>${p.pct}%</strong></div><div class="progressbar"><span style="width:${p.pct}%"></span></div><div class="project-facts"><div><small>PROJECT MANAGER</small>${esc(p.owner||'Belum ditentukan')}</div><div><small>TARGET SELESAI${!p.due&&p.deadline?' · DARI TASK':''}</small>${esc(projectDate(p.deadline))}</div></div>${p.lateTasks?`<span class="project-state late">${p.lateTasks} task terlambat</span>`:''}<div class="actions"><button type="button" class="blue" ${projectCommand('detail',p.key)}>Lihat tracking</button><button type="button" ${projectCommand('edit',p.key)}>Atur project</button><button type="button" ${projectCommand('gantt',p.key)}>▥ Gantt</button></div></article>`).join(''):'<div class="empty"><strong>Belum ada project yang cocok</strong>Tambah project atau gunakan nama project pada task.</div>';if(selectedProjectKey)renderProjectDetail(selectedProjectKey);else $('projectDetail').classList.add('hidden')}
function renderProjectDetail(key){const p=collectProjects().find(p=>p.key===key);const target=$('projectDetail');if(!p){target.classList.add('hidden');return}selectedProjectKey=key;target.classList.remove('hidden');const milestones=p.milestones||[];target.innerHTML=`<div class="project-detail-head"><div><div class="dash-kicker">PROJECT DETAIL</div><h2>${esc(p.name)}</h2><span class="project-state">${p.state}</span></div><div class="actions" style="margin:0"><button type="button" ${projectCommand('edit',key)}>Edit project</button><button type="button" class="blue" ${projectCommand('task',key)}>＋ Task project</button><button type="button" aria-label="Tutup detail project" ${projectCommand('close',key)}>×</button></div></div><p class="project-detail-note">${esc(p.description||'Belum ada catatan lingkup atau update project.')}</p><div class="project-timeline">Mulai: <strong>${esc(projectDate(p.start))}</strong> &nbsp; → &nbsp; Target: <strong>${esc(projectDate(p.deadline))}</strong>${!p.due&&p.deadline?' (deadline task terakhir)':''}</div><div class="project-summary"><span>${p.count} task · ${p.done} selesai · ${p.lateTasks} terlambat</span><strong>${p.pct}%</strong></div><div class="progressbar"><span style="width:${p.pct}%"></span></div>${renderProjectStages(p,false)}<div class="project-section-label">Milestone tambahan <span class="project-count-label">${milestones.filter(m=>m.done).length}/${milestones.length} tercapai</span></div>${milestones.length?milestones.map(m=>`<label class="milestone-row ${m.done?'complete':''}"><input type="checkbox" ${m.done?'checked':''} data-project-milestone="${esc(m.id)}" data-project-key="${esc(key)}"><span>${esc(m.title)}</span></label>`).join(''):'<p class="helper">Tambahkan milestone melalui Edit project, misalnya kick-off, review, dan laporan final.</p>'}<div class="project-section-label">Task project</div><div class="project-task-list">${p.items.length?p.items.map(renderTaskCard).join(''):'<div class="project-task-empty">Belum ada task. Pilih “＋ Task project” untuk mulai.</div>'}</div>`}
function openProjectEditor(key){$('projectDialog').dataset.origin=document.querySelector('.view.active')?.id||'projectsView';const p=key?collectProjects().find(p=>p.key===key):null;$('projectForm').reset();$('projectFormError').textContent='';$('projectEditKey').value=p?.key||'';$('projectEditorHeading').textContent=p?'Atur project':'Project baru';$('projectFolder').innerHTML='<option value="">Tanpa folder</option>'+folders.map(f=>`<option value="${esc(f.id)}">${esc(f.name)}</option>`).join('');for(const [field,property] of [['projectName','name'],['projectFolder','folderId'],['projectClient','client'],['projectOwner','owner'],['projectStart','start'],['projectDue','due'],['projectDescription','description']])$(field).value=p?.[property]||'';$('projectPriority').value=p?.priority||'Normal';$('projectStage').value=p?.stage||'Preparation';$('projectMilestones').value=(p?.milestones||[]).map(m=>m.title).join('\n');$('projectDialog').showModal();$('projectName').focus()}
$('projectForm').onsubmit=e=>{e.preventDefault();const name=$('projectName').value.trim(),folderId=$('projectFolder').value,oldKey=$('projectEditKey').value,key=projectKey(folderId,name),existing=collectProjects();if(!name){$('projectFormError').textContent='Nama project wajib diisi.';return}if(key!==oldKey&&existing.some(p=>p.key===key)){$('projectFormError').textContent='Project dengan nama dan folder ini sudah ada. Gunakan Atur project.';return}const start=$('projectStart').value,due=$('projectDue').value;if([start,due].some(d=>d&&dateNumber(d)===null)){$('projectFormError').textContent='Gunakan tanggal tahun 1900–2200.';return}if(start&&due&&start>due){$('projectFormError').textContent='Target selesai tidak boleh sebelum tanggal mulai.';return}const old=existing.find(p=>p.key===oldKey);const names=[...new Set($('projectMilestones').value.split('\n').map(x=>x.trim()).filter(Boolean))];const milestones=names.map(title=>(old?.milestones||[]).find(m=>m.title===title)||{id:uid(),title,done:false});const record={id:old?.id||uid(),name,folderId,client:$('projectClient').value.trim(),owner:$('projectOwner').value.trim(),priority:$('projectPriority').value,stage:$('projectStage').value,start,due,description:$('projectDescription').value.trim(),milestones,updated:stamp()};if(oldKey&&oldKey!==key){tasks.forEach(t=>{if(projectKey(t.folderId,t.project)===oldKey){t.project=name;t.folderId=folderId}});notes.forEach(n=>{if(projectKey(n.folderId,n.project)===oldKey){n.project=name;n.folderId=folderId}})}projectRecords=projectRecords.filter(p=>projectKey(p.folderId,p.name)!==oldKey);projectRecords.push(record);localStorage.setItem('imxProjects',JSON.stringify(projectRecords));selectedProjectKey=key;persist();persistNotes();$('projectDialog').close();const origin=$('projectDialog').dataset.origin;
 if(origin==='inputView'){$('project').value=name;$('folder').value=folderId;syncTaskProjectTarget();scheduleDraft()}
 else if(origin==='ganttView'){if($('ganttProject').value!=='all'||oldKey!==key){$('ganttProject').value=key}renderGantt()}
 else showView('projectsView');toast('Project berhasil disimpan')};
$('projectSearch').oninput=renderProjects;$('projectStateFilter').onchange=renderProjects;
$('projectsView').addEventListener('click',e=>{const b=e.target.closest('[data-project-action]');if(!b)return;const key=b.dataset.projectKey,action=b.dataset.projectAction;if(action==='detail'){renderProjectDetail(key);$('projectDetail').scrollIntoView({behavior:'smooth',block:'start'})}if(action==='edit')openProjectEditor(key);if(action==='gantt'){showView('ganttView');$('ganttProject').value=key;ganttCollapsed.clear();renderGantt()}if(action==='close'){selectedProjectKey=null;$('projectDetail').classList.add('hidden')}if(action==='task'){const p=collectProjects().find(p=>p.key===key);if(!p)return;if(($('title').value||subs.length)&&!confirm('Ganti form yang sedang diisi? Draft tersimpan dapat dipulihkan.'))return;writeDraft();reset();$('project').value=p.name;$('folder').value=p.folderId||'';$('pic').value=p.owner||'';focusInputSection('inputProjectSection','title')}});
$('projectsView').addEventListener('change',e=>{const box=e.target.closest('[data-project-milestone]');if(!box)return;const p=projectRecords.find(p=>projectKey(p.folderId,p.name)===box.dataset.projectKey),m=p?.milestones?.find(m=>m.id===box.dataset.projectMilestone);if(!m)return;m.done=box.checked;p.updated=stamp();localStorage.setItem('imxProjects',JSON.stringify(projectRecords));renderProjects();toast('Milestone diperbarui')});
renderProjects();

function renderProjectStages(p,compact=false){const index=PROJECT_STAGES.indexOf(p.stage);return `<section class="stage-block ${compact?'stage-compact':''}" aria-label="Milestone project"><div class="stage-head"><strong>Milestone · ${esc(p.stage)}</strong><small>Tahap ${index+1} dari 4</small></div><div class="stage-track">${PROJECT_STAGES.map((stage,i)=>`<div class="stage-step ${i<index?'reached':''} ${i===index?'current':''} ${i===3?'stage-final':''}" ${i===index?'aria-current="step"':''}><span class="stage-number">${i<index||index===3&&i===3?'✓':i+1}</span><span>${stage}</span></div>`).join('')}</div>${compact?'':`<div class="stage-controls"><label for="detailProjectStage">Tahap aktif</label><select id="detailProjectStage" data-project-stage="${esc(p.key)}">${PROJECT_STAGES.map(stage=>`<option ${stage===p.stage?'selected':''}>${stage}</option>`).join('')}</select></div><p class="stage-note">Pilih tahap sesuai kondisi project. Tahap sebelumnya ditandai tercapai. Perubahan tahap tidak mengubah checklist atau status task.</p>${p.stage==='Done'&&p.count>p.done?`<p class="stage-warning">Tahap project Done, tetapi ${p.count-p.done} task masih belum selesai.</p>`:''}`}</section>`}
function setProjectStage(key,stage){if(!PROJECT_STAGES.includes(stage))return;const project=collectProjects().find(p=>p.key===key);if(!project)return;const previous=project.stage;let record=projectRecords.find(p=>projectKey(p.folderId,p.name)===key);if(!record){record={id:uid(),name:project.name,folderId:project.folderId||'',milestones:project.milestones||[]};projectRecords.push(record)}record.stage=stage;record.updated=stamp();localStorage.setItem('imxProjects',JSON.stringify(projectRecords));renderProjects();offerUndo('Milestone project: '+stage,()=>{record.stage=previous;record.updated=stamp();localStorage.setItem('imxProjects',JSON.stringify(projectRecords));renderProjects()})}
$('projectsView').addEventListener('change',e=>{const select=e.target.closest('[data-project-stage]');if(select)setProjectStage(select.dataset.projectStage,select.value)});

function attachmentButton(taskId,nodeId,attachments){const list=Array.isArray(attachments)?attachments:[];return `<button type="button" class="attachment-button" data-attachments-task="${esc(taskId)}" ${nodeId?`data-attachments-node="${esc(nodeId)}"`:''}>▧ Lampiran <span>${list.length}</span></button>${list.length?`<span class="attachment-summary">${list.filter(a=>a.kind==='file').length} file · ${list.filter(a=>a.kind==='link').length} link</span>`:''}`}
function findAttachmentNode(nodes,id){for(const n of nodes||[]){if(n.id===id)return n;const found=findAttachmentNode(n.children,id);if(found)return found}return null}
function mergeNodeAttachments(nodes,oldNodes){return nodes.map(n=>{const old=findAttachmentNode(oldNodes,n.id);return {...n,attachments:editorDocuments.get(n.id)??old?.attachments??n.attachments??[],children:mergeNodeAttachments(n.children||[],oldNodes)}})}
function purposeLabel(value){
 const code={'For Information':'IFI','For Review':'IFR','For Approval':'IFA','For Construction':'IFC'}[value];
 return code?code+' · '+value:value||'Belum ditentukan';
}
function editorDocumentList(node){
 const key=node?.id??null;
 if(editorDocuments.has(key))return editorDocuments.get(key);
 const task=tasks.find(t=>t.id===$('id').value);
 return (node?findAttachmentNode(task?.subs,key)?.attachments??node.attachments:task?.attachments)??[];
}
function editorDocumentPanel(node){
 const list=editorDocumentList(node),key=jsArg(node?.id||'');
 return `<section class="editor-docs"><div class="editor-doc-head"><strong>Dokumen ${node?'':'tugas utama'} (${list.length})</strong><button type="button" onclick="openEditorDocuments(${key})">＋ Upload file / link</button></div>${list.map(a=>`<div class="editor-doc-row"><span>${esc(a.name)}</span><small>${esc(purposeLabel(a.purpose))}</small>${a.kind==='link'&&safeDocumentURL(a.url)?`<a target="_blank" rel="noopener noreferrer" href="${esc(safeDocumentURL(a.url))}">View</a><a target="_blank" rel="noopener noreferrer" download href="${esc(safeDocumentURL(a.downloadUrl)||safeDocumentURL(a.url))}">Download</a>`:`<button type="button" onclick="openEditorDocuments(${key});actOnAttachment('view',${jsArg(a.id)})">View</button><button type="button" onclick="openEditorDocuments(${key});actOnAttachment('download',${jsArg(a.id)})">Download</button>`}</div>`).join('')}</section>`;
}
function openEditorDocuments(nodeId){openAttachments(null,nodeId||null,true)}
function resolveAttachmentTarget(){
 if(attachmentTarget?.editor){
  const node=attachmentTarget.nodeId?findAttachmentNode(subs,attachmentTarget.nodeId):null;
  if(attachmentTarget.nodeId&&!node)return null;
  return {title:node?.title||$('title').value||'Tugas baru',attachments:editorDocumentList(node)};
 }
 const task=tasks.find(t=>t.id===attachmentTarget?.taskId);return task?(attachmentTarget.nodeId?findAttachmentNode(task.subs,attachmentTarget.nodeId):task):null}
function openAttachments(taskId,nodeId=null,editor=false){if(attachmentBusy)return;attachmentTarget={taskId,nodeId,editor};const node=resolveAttachmentTarget();if(!node)return;$('attachmentContext').textContent=(nodeId?'Detail: ':'Task: ')+node.title;$('attachmentFiles').value='';$('attachmentLinkForm').reset();$('attachmentMessage').textContent='';$('attachmentPurpose').value='For Information';renderAttachments();$('attachmentDialog').showModal()}
function safeDocumentURL(value){try{const url=new URL(value);return ['https:','http:'].includes(url.protocol)?url.href:''}catch(e){return ''}}
function attachmentDB(){if(!attachmentDBPromise)attachmentDBPromise=new Promise((resolve,reject)=>{if(!window.indexedDB){reject(Error('Penyimpanan file tidak tersedia di browser ini. Gunakan link dokumen.'));return}const req=indexedDB.open('InfimechDocumentFiles',1);req.onupgradeneeded=()=>req.result.createObjectStore('files',{keyPath:'id'});req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)}).catch(e=>{attachmentDBPromise=null;throw e});return attachmentDBPromise}
async function fileDBAction(mode,action){const db=await attachmentDB();return new Promise((resolve,reject)=>{const tx=db.transaction('files',mode),req=action(tx.objectStore('files'));tx.oncomplete=()=>resolve(req?.result);tx.onerror=()=>reject(tx.error||Error('Gagal menyimpan file'));tx.onabort=()=>reject(tx.error||Error('Transaksi file dibatalkan'))})}
async function getAttachmentFile(id){return fileDBAction('readonly',store=>store.get(id))}
function attachmentMessage(text,error=false){$('attachmentMessage').textContent=text;$('attachmentMessage').classList.toggle('attachment-status-error',error)}
function saveAttachmentMetadata(node,list){
 if(attachmentTarget?.editor){
  node.attachments=list;
  editorDocuments.set(attachmentTarget.nodeId,list);
  writeDraft();renderSubEdit();renderAttachments();return;
 }
 const previous=node.attachments;node.attachments=list;try{persist()}catch(e){node.attachments=previous;throw Error('Metadata belum tersimpan. Penyimpanan browser mungkin penuh.')}renderAttachments()}
function renderAttachments(){const node=resolveAttachmentTarget();if(!node)return;const list=node.attachments||[];$('attachmentList').innerHTML=list.length?list.map(a=>{const viewURL=safeDocumentURL(a.url),downloadURL=safeDocumentURL(a.downloadUrl)||viewURL;return `<article class="attachment-item"><div class="grow"><strong>${esc(a.name)}</strong><div class="attachment-info">${a.kind==='link'?'Link eksternal':formatFileSize(a.size)} · ${esc(a.createdAt||'')}</div><select aria-label="Tujuan penerbitan ${esc(a.name)}" data-attachment-purpose="${esc(a.id)}">${DOCUMENT_PURPOSES.map(v=>`<option value="${v}" ${v===a.purpose?'selected':''}>${purposeLabel(v)}</option>`).join('')}</select></div><div class="actions">${a.kind==='link'?`${viewURL?`<a href="${esc(viewURL)}" target="_blank" rel="noopener noreferrer">View ↗</a><a href="${esc(downloadURL)}" target="_blank" rel="noopener noreferrer" download="${esc(a.name)}" title="Download mengikuti izin penyedia file">Download ↗</a>`:'<span class="inline-error">Link tidak valid</span>'}`:`<button type="button" data-file-action="view" data-file-id="${esc(a.id)}">View</button><button type="button" data-file-action="download" data-file-id="${esc(a.id)}">Download</button>`}<button type="button" data-file-action="remove" data-file-id="${esc(a.id)}" aria-label="Hapus lampiran ${esc(a.name)}">Hapus</button></div></article>`}).join(''):'<div class="empty">Belum ada lampiran. Unggah file atau tambahkan link dokumen.</div>'}
function formatFileSize(size=0){return size<1024?size+' B':size<1048576?(size/1024).toFixed(1)+' KB':(size/1048576).toFixed(1)+' MB'}
$('uploadAttachments').onclick=async()=>{const node=resolveAttachmentTarget(),files=[...$('attachmentFiles').files];if(!node||!files.length){attachmentMessage('Pilih file terlebih dahulu.',true);return}const button=$('uploadAttachments');button.disabled=true;attachmentBusy=true;const purpose=$('attachmentPurpose').value;$('attachmentDialog').querySelectorAll('input,select,button').forEach(e=>e.disabled=true);let saved=0;try{for(const file of files){attachmentMessage('Mengunggah '+file.name+'…');const id='doc-'+uid();const bytes=await readFileBytes(file);await fileDBAction('readwrite',store=>store.put({id,bytes,type:file.type,name:file.name}));const metadata={id,kind:'file',name:file.name,size:file.size,type:file.type,purpose,createdAt:stamp()};try{saveAttachmentMetadata(node,[...(node.attachments||[]),metadata])}catch(e){await fileDBAction('readwrite',store=>store.delete(id));throw e}saved++}$('attachmentFiles').value='';attachmentMessage(saved+' file berhasil diunggah.')}catch(e){attachmentMessage(saved+' file tersimpan. '+e.message,true)}finally{attachmentBusy=false;$('attachmentDialog').querySelectorAll('input,select,button').forEach(e=>e.disabled=false)}};
function readFileBytes(file){return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error('File tidak dapat dibaca'));reader.readAsArrayBuffer(file)})}
$('attachmentLinkForm').onsubmit=e=>{e.preventDefault();const node=resolveAttachmentTarget(),name=$('attachmentLinkName').value.trim(),url=safeDocumentURL($('attachmentLinkUrl').value),downloadRaw=$('attachmentDownloadUrl').value.trim(),downloadUrl=safeDocumentURL(downloadRaw);if(!node)return;if(!name||!url||(downloadRaw&&!downloadUrl)){attachmentMessage('Isi nama dan link HTTP/HTTPS yang valid.',true);return}try{saveAttachmentMetadata(node,[...(node.attachments||[]),{id:'doc-'+uid(),kind:'link',name,url,downloadUrl,purpose:$('attachmentPurpose').value,createdAt:stamp()}]);$('attachmentLinkForm').reset();attachmentMessage('Link berhasil ditambahkan.')}catch(e){attachmentMessage(e.message,true)}};
function triggerDownload(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000)}
async function actOnAttachment(action,id){const node=resolveAttachmentTarget(),a=node?.attachments?.find(a=>a.id===id);if(!a)return;try{if(action==='remove'){if(!confirm('Hapus lampiran "'+a.name+'" dari pekerjaan ini?'))return;saveAttachmentMetadata(node,node.attachments.filter(x=>x.id!==id));attachmentMessage('Lampiran dihapus.');return}const stored=await getAttachmentFile(id);if(!stored)throw Error('File tidak ditemukan di browser ini. Import backup yang menyertakan file atau unggah ulang.');const blob=new Blob([stored.bytes],{type:stored.type||'application/octet-stream'});if(action==='download'){triggerDownload(blob,a.name);attachmentMessage('Download dimulai.');return}const body=$('filePreviewBody');body.replaceChildren();$('filePreviewTitle').textContent=a.name;if(previewObjectURL)URL.revokeObjectURL(previewObjectURL);previewObjectURL=null;const type=stored.type||'';if(['image/png','image/jpeg','image/gif','image/webp','image/bmp','image/avif'].includes(type)){previewObjectURL=URL.createObjectURL(blob);const img=document.createElement('img');img.src=previewObjectURL;img.alt=a.name;body.appendChild(img)}else if(type==='application/pdf'){previewObjectURL=URL.createObjectURL(blob);const frame=document.createElement('iframe');frame.title=a.name;frame.src=previewObjectURL;body.appendChild(frame)}else if(type==='text/plain'||type==='text/csv'||type==='application/json'||/\.(txt|csv|log|json)$/i.test(a.name)){const pre=document.createElement('pre');pre.textContent=new TextDecoder().decode(stored.bytes.slice(0,1048576))+(stored.bytes.byteLength>1048576?'\n[Preview dibatasi 1 MB; download untuk isi lengkap.]':'');body.appendChild(pre)}else{const p=document.createElement('p');p.className='guidance';p.textContent='Preview format ini tidak tersedia. Download untuk membuka file dengan aplikasi yang sesuai.';body.appendChild(p)}const download=document.createElement('button');download.className='blue';download.textContent='Download file';download.onclick=()=>triggerDownload(blob,a.name);body.appendChild(download);$('filePreviewDialog').showModal()}catch(e){attachmentMessage(e.message,true)}}
document.addEventListener('click',e=>{const b=e.target.closest('[data-attachments-task]');if(b){openAttachments(b.dataset.attachmentsTask,b.dataset.attachmentsNode||null);if(b.dataset.registerFile&&$('attachmentDialog').open){const item=[...$('attachmentList').querySelectorAll('[data-attachment-purpose]')].find(el=>el.dataset.attachmentPurpose===b.dataset.registerFile)?.closest('.attachment-item');if(item){item.dataset.selected='true';item.scrollIntoView({block:'nearest'});item.querySelector('a,button,select')?.focus({preventScroll:true})}}}});
$('attachmentList').addEventListener('click',e=>{const b=e.target.closest('[data-file-action]');if(b)actOnAttachment(b.dataset.fileAction,b.dataset.fileId)});
$('attachmentList').addEventListener('change',e=>{const select=e.target.closest('[data-attachment-purpose]');if(!select)return;const node=resolveAttachmentTarget();try{saveAttachmentMetadata(node,(node.attachments||[]).map(a=>a.id===select.dataset.attachmentPurpose?{...a,purpose:select.value}:a));attachmentMessage('Tujuan penerbitan diperbarui.')}catch(e){attachmentMessage(e.message,true)}});
$('filePreviewDialog').addEventListener('close',()=>{if(previewObjectURL)URL.revokeObjectURL(previewObjectURL);previewObjectURL=null;$('filePreviewBody').replaceChildren()});
function allAttachmentMetadata(source=tasks){const result=[];function walk(node){result.push(...(node.attachments||[]));(node.subs||node.children||[]).forEach(walk)}source.forEach(walk);return result}
function bufferToBase64(bytes){let binary='';const arr=new Uint8Array(bytes);for(let i=0;i<arr.length;i+=32768)binary+=String.fromCharCode(...arr.subarray(i,i+32768));return btoa(binary)}
async function buildFullBackup(){const refs=[...new Map(allAttachmentMetadata().filter(a=>a.kind==='file').map(a=>[a.id,a])).values()],fileData=[];for(const a of refs){const stored=await getAttachmentFile(a.id);if(!stored)throw Error('File "'+a.name+'" tidak tersedia. Unggah ulang atau hapus referensi sebelum export backup lengkap.');fileData.push({id:stored.id,name:stored.name,type:stored.type,base64:bufferToBase64(stored.bytes)})}return {format:'infimech-task-tracker',version:4,exportedAt:new Date().toISOString(),tasks,folders,notes,projects:projectRecords,fileData}}
async function restoreAttachmentBackup(data){if(!Array.isArray(data.fileData)||!data.fileData.length)return;const allowed=new Set(allAttachmentMetadata(data.tasks||[]).filter(a=>a.kind==='file').map(a=>a.id));const records=data.fileData.map(f=>{if(typeof f.id!=='string'||typeof f.base64!=='string'||!allowed.has(f.id))throw Error('Data lampiran backup tidak valid.');const binary=atob(f.base64),bytes=new Uint8Array(binary.length);for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);return {id:f.id,name:String(f.name||'file'),type:String(f.type||''),bytes:bytes.buffer}});await fileDBAction('readwrite',store=>{for(const record of records)store.put(record)})}
$('export').onclick=async()=>{const button=$('export');if(attachmentBusy){toast('Tunggu unggahan file selesai sebelum membuat backup.');return}button.disabled=true;button.textContent='Menyiapkan file…';try{const backup=await buildFullBackup();triggerDownload(new Blob([JSON.stringify(backup)],{type:'application/json'}),'infimech-full-backup.json');toast('Backup lengkap beserta file siap diunduh')}catch(e){alert('Export gagal: '+e.message)}finally{button.disabled=false;button.textContent='Export backup + file'}};
$('export').textContent='Export backup + file';

function ganttNodeKey(taskId,nodeId=null){return JSON.stringify([taskId,nodeId])}
function ganttRows(all=false){const selected=all?'all':$('ganttProject').value;const rows=[];function walk(task,node,depth,parentKey,wbs){const key=ganttNodeKey(task.id,node===task?null:node.id),children=node===task?(task.subs||[]):(node.children||[]);const row={key,parentKey,depth,wbs,folderId:task.folderId,project:task.project,taskId:task.id,node,title:node.title||'Tanpa nama',childKeys:[],start:dateNumber(node.start),finish:dateNumber(node.due),pct:node===task?taskPct(task):node.done?100:node.children?.length?Math.round(countDoneNodes(node.children)/countNodes(node.children)*100):0};rows.push(row);children.forEach((child,i)=>{row.childKeys.push(ganttNodeKey(task.id,child.id));walk(task,child,depth+1,key,wbs+'.'+(i+1))})}tasks.filter(t=>selected==='all'||projectKey(t.folderId,t.project)===selected).forEach((t,i)=>walk(t,t,0,null,String(i+1)));const map=new Map(rows.map(r=>[r.key,r]));[...rows].reverse().forEach(r=>{const childRows=r.childKeys.map(k=>map.get(k));const starts=[r.start,...childRows.map(c=>c.rangeStart)].filter(Number.isFinite),finishes=[r.finish,...childRows.map(c=>c.rangeFinish)].filter(Number.isFinite);r.rangeStart=starts.length?Math.min(...starts):null;r.rangeFinish=finishes.length?Math.max(...finishes):null});return rows}
function countDoneNodes(nodes){return (nodes||[]).reduce((n,x)=>n+(x.done?1:0)+countDoneNodes(x.children),0)}
function dateNumber(date){if(!/^\d{4}-\d{2}-\d{2}$/.test(date||''))return null;if(Number(date.slice(0,4))<1900||Number(date.slice(0,4))>2200)return null;const n=Date.parse(date+'T00:00:00Z');return Number.isFinite(n)&&new Date(n).toISOString().slice(0,10)===date?Math.floor(n/86400000):null}
function ganttDate(day){return new Date(day*86400000).toLocaleDateString('id-ID',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'})}
function ganttAttr(key){return `data-gantt-edit="${esc(key)}"`}
function renderGantt(){const selection=$('ganttProject').value||'all';const projects=collectProjects();$('ganttProject').innerHTML='<option value="all">Semua project / pekerjaan</option>'+projects.map(p=>`<option value="${esc(p.key)}">${esc(p.name)} · ${esc(folders.find(f=>f.id===p.folderId)?.name||'Tanpa folder')}</option>`).join('');$('ganttProject').value=[...$('ganttProject').options].some(o=>o.value===selection)?selection:'all';const displayedProjects=projects.filter(p=>$('ganttProject').value==='all'||p.key===$('ganttProject').value);
 const activities=ganttRows();
 const rows=displayedProjects.flatMap(p=>[{
  isProject:true,key:'project:'+p.key,projectKey:p.key,parentKey:null,depth:0,wbs:'',title:p.name,
  rangeStart:dateNumber(p.start),rangeFinish:dateNumber(p.deadline),start:dateNumber(p.start),finish:dateNumber(p.deadline),
  childKeys:[],pct:p.pct,node:{},derived:!p.due
 },...activities.filter(r=>projectKey(r.folderId,r.project)===p.key)]);
 rows.push(...activities.filter(r=>!String(r.project||'').trim()));
 const map=new Map(rows.map(r=>[r.key,r])),visible=rows.filter(r=>{let parent=r.parentKey;while(parent){if(ganttCollapsed.has(parent))return false;parent=map.get(parent)?.parentKey}return true});const today=dateNumber(localDate()),points=rows.flatMap(r=>[r.rangeStart,r.rangeFinish]).filter(Number.isFinite);const first=(points.length?Math.min(...points):today)-4,last=(points.length?Math.max(...points):today+30)+5;const scale=$('ganttScale').value,px=Math.min(scale==='day'?34:scale==='week'?13:4,24000/(last-first+1));const days=last-first+1,width=Math.max(740,days*px),step=Math.max(scale==='day'?1:scale==='week'?7:30,Math.ceil(65/px)),height=64+visible.length*44;const x=day=>(day-first)*px;const left=visible.map(r=>`<div class="gantt-name-row ${r.isProject?'gantt-project-row':''}" style="padding-left:${Math.min(r.depth,10)*14+6}px">${r.childKeys.length?`<button type="button" class="gantt-toggle" data-gantt-toggle="${esc(r.key)}" aria-expanded="${!ganttCollapsed.has(r.key)}" aria-label="Buka atau lipat ${esc(r.title)}">${ganttCollapsed.has(r.key)?'▶':'▼'}</button>`:'<span style="width:24px;flex:none"></span>'}<button type="button" class="gantt-name-button ${r.childKeys.length?'parent':''}" ${ganttAttr(r.key)} title="${esc(r.title)}">${r.isProject?'Proyek ·':r.wbs} ${esc(r.title)}</button><span class="gantt-duration">${Number.isFinite(r.rangeStart)&&Number.isFinite(r.rangeFinish)?Math.max(0,r.rangeFinish-r.rangeStart+1)+' hari':'—'}</span></div>`).join('');let svg=`<svg class="gantt-chart" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="Timeline project"><defs><marker id="ganttArrow" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0 0L6 3L0 6Z" fill="#7c8da3"/></marker></defs><rect width="${width}" height="64" fill="#f7faff"/>`;for(let d=first;d<=last;d+=step){const date=new Date(d*86400000);svg+=`<line x1="${x(d)}" y1="32" x2="${x(d)}" y2="${height}" stroke="#edf1f6"/><text x="${x(d)+5}" y="49" font-size="10" fill="#71839c">${esc(date.toLocaleDateString('id-ID',{day:'numeric',month:scale==='month'?'short':undefined,timeZone:'UTC'}))}</text>`}let previousMonth='',lastMonthX=-1000;for(let d=first;d<=last;d++){const date=new Date(d*86400000),month=date.toLocaleDateString('id-ID',{month:'long',year:'numeric',timeZone:'UTC'});if(month!==previousMonth&&x(d)-lastMonthX>=115){lastMonthX=x(d);svg+=`<text x="${x(d)+5}" y="20" font-size="11" fill="#486889">${esc(month)}</text>`;previousMonth=month}}visible.forEach((r,i)=>{const y=64+i*44;svg+=`<line x1="0" y1="${y+44}" x2="${width}" y2="${y+44}" stroke="#eff2f7"/>`;if(Number.isFinite(r.rangeStart)&&Number.isFinite(r.rangeFinish)&&r.rangeStart<=r.rangeFinish){const bx=x(r.rangeStart),bw=Math.max(px,(r.rangeFinish-r.rangeStart+1)*px),bh=r.childKeys.length?10:18;svg+=`<g class="gantt-bar" tabindex="0" role="button" ${ganttAttr(r.key)} aria-label="Atur ${esc(r.title)}, ${ganttDate(r.rangeStart)} sampai ${ganttDate(r.rangeFinish)}"><title>${esc(r.title)} · ${ganttDate(r.rangeStart)} – ${ganttDate(r.rangeFinish)} · ${r.pct}%</title><rect x="${bx}" y="${y+14}" width="${bw}" height="${bh}" rx="3" fill="${r.childKeys.length?'#8798ae':'#3487ec'}"/><rect x="${bx}" y="${y+14}" width="${bw*r.pct/100}" height="${bh}" rx="3" fill="${r.childKeys.length?'#5e728e':'#1b52a4'}"/></g>`}
 if(Number.isFinite(r.rangeFinish)&&(r.isProject||r.rangeStart===null)){
 const mx=x(r.rangeFinish)+px/2,my=y+23;
 svg+=`<g class="gantt-bar" tabindex="0" role="button" ${ganttAttr(r.key)} aria-label="Deadline ${esc(r.title)} ${ganttDate(r.rangeFinish)}"><title>${r.derived?'Target dari jadwal tugas':'Deadline'} · ${ganttDate(r.rangeFinish)}</title><path d="M${mx} ${my-8}l8 8 -8 8 -8 -8Z" fill="#173e81" stroke="white"/></g>`;
 }else if(Number.isFinite(r.rangeStart)&&r.rangeFinish===null){
 const cx=x(r.rangeStart)+px/2;
 svg+=`<g class="gantt-bar" role="button" tabindex="0" ${ganttAttr(r.key)} aria-label="Mulai ${esc(r.title)} · ${ganttDate(r.rangeStart)}"><title>Mulai · ${ganttDate(r.rangeStart)}</title><circle cx="${cx}" cy="${y+23}" r="6" fill="#2563eb"/></g>`;
 }else if(!(Number.isFinite(r.rangeStart)&&Number.isFinite(r.rangeFinish)&&r.rangeStart<=r.rangeFinish))svg+=`<text x="12" y="${y+27}" font-size="11" fill="#9aa7b9">${r.start!==null||r.finish!==null?'Lengkapi tanggal mulai & selesai':'Belum dijadwalkan'}</text>`});const warnings=[];rows.forEach(r=>{if(r.start!==null&&r.finish!==null&&r.start>r.finish)warnings.push(r.title+': tanggal selesai sebelum mulai.');(r.node.predecessors||[]).forEach(key=>{const pred=map.get(key);if(!pred){warnings.push(r.title+': predecessor berada di luar tampilan atau telah dihapus.');return}if(Number.isFinite(pred.rangeFinish)&&Number.isFinite(r.rangeStart)&&r.rangeStart<=pred.rangeFinish)warnings.push(r.title+': mulai sebelum predecessor '+pred.title+' selesai (Finish-to-Start).');const i=visible.indexOf(r),j=visible.indexOf(pred);if(i<0||j<0||!Number.isFinite(r.rangeStart)||!Number.isFinite(pred.rangeFinish))return;const sx=x(pred.rangeFinish+1),sy=64+j*44+23,tx=x(r.rangeStart),ty=64+i*44+23,bend=Math.max(sx+10,tx-12);svg+=`<path d="M${sx} ${sy}H${bend}V${ty}H${tx}" fill="none" stroke="#7c8da3" stroke-width="1.2" marker-end="url(#ganttArrow)" pointer-events="none"/>`})});if(today>=first&&today<=last)svg+=`<line x1="${x(today)}" y1="0" x2="${x(today)}" y2="${height}" stroke="#c16aaa" stroke-width="1.5" stroke-dasharray="5 4"/><text x="${x(today)+4}" y="61" fill="#a34d8b" font-size="9">Hari ini</text>`;svg+='</svg>';$('ganttCanvas').innerHTML=rows.length?`<div class="gantt-grid"><div class="gantt-left"><div class="gantt-table-head"><span>Nama pekerjaan / WBS</span><span>Hari</span></div>${left}</div><div>${svg}</div></div>`:'<div class="empty">Belum ada task untuk project ini. Tambahkan task melalui Project Tracking.</div>';$('ganttSummary').textContent=points.length?`Rentang jadwal: ${ganttDate(first+4)} – ${ganttDate(last-5)} · ${last-first-8} hari kalender · ${displayedProjects.length} proyek · ${activities.length} aktivitas`:'Belum ada jadwal lengkap. Klik nama pekerjaan untuk mengisi tanggal mulai dan selesai.';$('ganttWarnings').innerHTML=warnings.map(w=>`<div class="gantt-warning-item">${esc(w)}</div>`).join('');$('ganttViewport').dataset.todayX=String(x(today));$('ganttViewport').dataset.todayInRange=String(today>=first&&today<=last)}
function ganttToday(){if($('ganttViewport').dataset.todayInRange!=='true'){toast('Hari ini berada di luar rentang jadwal project.');return}$('ganttViewport').scrollLeft=Math.max(0,Number($('ganttViewport').dataset.todayX)-120)}
function ganttRelated(a,b,rows){const map=new Map(rows.map(r=>[r.key,r]));function ancestor(key,target){let p=map.get(key)?.parentKey;while(p){if(p===target)return true;p=map.get(p)?.parentKey}return false}return a===b||ancestor(a,b)||ancestor(b,a)}
function openGanttEditor(key){if(key.startsWith('project:')){openProjectEditor(key.slice(8));return}const rows=ganttRows(),row=rows.find(r=>r.key===key);if(!row)return;ganttEditingKey=key;$('ganttDialogContext').textContent=row.wbs+' · '+row.title;$('ganttStart').value=row.node.start||'';$('ganttFinish').value=row.node.due||'';$('ganttError').textContent='';const candidates=rows.filter(r=>!ganttRelated(key,r.key,rows));$('ganttPredecessors').innerHTML=candidates.length?candidates.map(r=>`<label><input type="checkbox" value="${esc(r.key)}" ${(row.node.predecessors||[]).includes(r.key)?'checked':''}>${r.wbs} ${esc(r.title)}</label>`).join(''):'<span class="helper">Belum ada aktivitas lain yang dapat menjadi predecessor.</span>';$('ganttDialog').showModal()}
function ganttHasCycle(rows,editedKey,predecessors){const map=new Map(rows.map(r=>[r.key,r])),visiting=new Set(),visited=new Set();function visit(key){if(visiting.has(key))return true;if(visited.has(key)||!map.has(key))return false;visiting.add(key);const deps=key===editedKey?predecessors:map.get(key).node.predecessors||[];if(deps.some(visit))return true;visiting.delete(key);visited.add(key);return false}return rows.some(r=>visit(r.key))}
$('ganttForm').onsubmit=e=>{e.preventDefault();const rows=ganttRows(),row=rows.find(r=>r.key===ganttEditingKey);if(!row)return;const start=$('ganttStart').value,finish=$('ganttFinish').value,visibleDeps=[...$('ganttPredecessors').querySelectorAll('input:checked')].map(i=>i.value),deps=[...new Set([...visibleDeps,...(row.node.predecessors||[]).filter(key=>!rows.some(r=>r.key===key))])];if([start,finish].some(d=>d&&dateNumber(d)===null)){$('ganttError').textContent='Gunakan tanggal valid antara tahun 1900–2200.';return}if(start&&finish&&start>finish){$('ganttError').textContent='Tanggal selesai tidak boleh sebelum tanggal mulai.';return}if(ganttHasCycle(ganttRows(true),row.key,deps)){$('ganttError').textContent='Hubungan ini membentuk dependensi melingkar. Pilih predecessor lain.';return}row.node.start=start;row.node.due=finish;row.node.predecessors=deps;const task=tasks.find(t=>t.id===row.taskId);task.updated=stamp();if($('id').value===task.id){
 if(row.node===task){$('taskStart').value=start;$('due').value=finish}
 else{const draftNode=findAttachmentNode(subs,row.node.id);if(draftNode){Object.assign(draftNode,{start,due:finish,predecessors:deps});renderSubEdit()}}
 scheduleDraft();
 }persist();$('ganttDialog').close();renderGantt();toast('Jadwal dan dependency disimpan')};
$('ganttProject').onchange=()=>{ganttCollapsed.clear();renderGantt()};$('ganttScale').onchange=renderGantt;
$('ganttCanvas').addEventListener('click',e=>{const edit=e.target.closest('[data-gantt-edit]'),toggle=e.target.closest('[data-gantt-toggle]');if(edit)openGanttEditor(edit.dataset.ganttEdit);if(toggle){const key=toggle.dataset.ganttToggle;ganttCollapsed.has(key)?ganttCollapsed.delete(key):ganttCollapsed.add(key);renderGantt()}});
$('ganttCanvas').addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target.matches('g[data-gantt-edit]')){e.preventDefault();openGanttEditor(e.target.dataset.ganttEdit)}});

function jsArg(value){return esc(JSON.stringify(String(value)))}
function validateWorkspaceImport(data){const list=Array.isArray(data)?data:data?.tasks;if(!Array.isArray(list))throw Error('Backup harus berisi daftar task.');const ids=new Set();function validateNode(n,depth=0){if(!n||typeof n!=='object'||Array.isArray(n)||typeof n.title!=='string')throw Error('Nama task/detail pada backup tidak valid.');if(depth>20)throw Error('Hierarki backup melebihi 20 level.');if(n.id!=null&&typeof n.id!=='string')throw Error('ID task/detail harus berupa teks.');if(n.id){if(ids.has(n.id))throw Error('ID task/detail duplikat pada backup.');ids.add(n.id)}for(const key of ['project','pic','note','folderId','detail','start','due'])if(n[key]!=null&&typeof n[key]!=='string')throw Error('Kolom '+key+' pada backup harus berupa teks.');if(n.status!=null&&!['Open','In Progress','Review','Done'].includes(n.status))throw Error('Status task tidak dikenali.');if(n.predecessors!=null&&(!Array.isArray(n.predecessors)||n.predecessors.some(x=>typeof x!=='string')))throw Error('Dependency backup tidak valid.');if(n.attachments!=null&&(!Array.isArray(n.attachments)||n.attachments.some(a=>!a||typeof a.id!=='string'||typeof a.name!=='string'||!['file','link'].includes(a.kind))))throw Error('Lampiran backup tidak valid.');for(const key of ['subs','children']){if(n[key]!=null&&!Array.isArray(n[key]))throw Error('Hierarki backup tidak valid.');(n[key]||[]).forEach(c=>validateNode(c,depth+1))}}list.forEach(t=>validateNode(t));if(!Array.isArray(data)){for(const key of ['folders','notes','projects']){if(data[key]!=null&&!Array.isArray(data[key]))throw Error(key+' harus berupa daftar.');(data[key]||[]).forEach(item=>{if(!item||typeof item!=='object'||typeof item[key==='notes'?'title':'name']!=='string')throw Error('Data '+key+' tidak valid.')})}}}
document.addEventListener('toggle',e=>{const detail=e.target;if(detail.matches?.('[data-task-details]')&&detail.isConnected){if(detail.open)openTaskDetails.add(detail.dataset.taskDetails);else openTaskDetails.delete(detail.dataset.taskDetails)}},true);
document.addEventListener('click',e=>{document.querySelectorAll('.data-menu[open]').forEach(menu=>{if(!menu.contains(e.target))menu.open=false})});
$('attachmentDialog').addEventListener('cancel',e=>{if(attachmentBusy)e.preventDefault()});
// Capture open details before rerender so checkbox changes do not collapse the current branch.
const baseRender=render;
render=function(){document.querySelectorAll('.view.active [data-task-details]').forEach(el=>{if(el.open)openTaskDetails.add(el.dataset.taskDetails);else openTaskDetails.delete(el.dataset.taskDetails)});baseRender()};
// Keep the small-screen active tab within reach.
const baseShowView=showView;
showView=function(id){baseShowView(id);document.querySelector(`.navbtn[data-view="${id}"]`)?.scrollIntoView({block:'nearest',inline:'nearest',behavior:'smooth'})};
