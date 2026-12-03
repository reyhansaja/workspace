
window.$ = id => document.getElementById(id); const $ = window.$; const stamp=()=>new Date().toLocaleString('en-US',{dateStyle:'medium',timeStyle:'short'}), uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,5);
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
function expandAllProgress(){
  folders.forEach(f=>{
    const fk='folder::'+f.id;
    expandedProgressGroups.add(fk);
    tasks.filter(t=>String(t.folderId)===String(f.id)).forEach(t=>expandedProgressGroups.add(fk+'::project::'+(t.project||'No project')));
  });
  expandedProgressGroups.add('folder::__unassigned__');
  tasks.filter(t=>!t.folderId||!folders.some(f=>String(f.id)===String(t.folderId))).forEach(t=>expandedProgressGroups.add('folder::__unassigned__::project::'+(t.project||'No project')));
  render();
}
function collapseAllProgress(){expandedProgressGroups.clear();render()}
function groupButton(key,label,count,kind,isCollapsed){const safeKey=encodeURIComponent(key).replace(/'/g,'%27');return `<div class="${kind}-head" role="button" tabindex="0" aria-expanded="${!isCollapsed}" onclick="toggleProgressGroup(decodeURIComponent('${safeKey}'))" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();toggleProgressGroup(decodeURIComponent('${safeKey}'))}"><span class="tree-triangle">${isCollapsed?'▶':'▼'}</span><span>${label}</span><span class="tree-count">${count}</span></div>`}
const defaultFolders=[{id:'folder-it',name:'IT',description:'IT and system development'},{id:'folder-simulasi',name:'Simulation',description:'CFD, FEA, and engineering simulation'},{id:'folder-internal',name:'Internal Management',description:'Internal tasks and company management'}];
const seed=[{id:'a1',title:'Review CFD simulation results',project:'SO2 Scrubber',pic:'Engineer A',due:'2026-10-15',status:'In Progress',note:'Check convergence before final report.',updated:'Oct 12, 2026, 2:30 PM',subs:[{id:uid(),title:'Check solver residuals',detail:'Ensure residuals meet convergence criteria.',pic:'Engineer C',due:'2026-10-13',done:true},{id:uid(),title:'Validate pressure drop',detail:'Compare with design basis.',pic:'Engineer A',due:'2026-10-14',done:false}]},{id:'a2',title:'Revise FEA report',project:'Tank 190D-19',pic:'Engineer B',due:'2026-10-14',status:'Review',note:'Draft ready for inspection.',updated:'Oct 12, 2026, 3:45 PM',subs:[{id:uid(),title:'Update results table',detail:'',pic:'Engineer B',due:'2026-10-14',done:true}]}];
function persist(){if($('registerView').classList.contains('active'))renderRegister();localStorage.setItem('imxSimpleTasks',JSON.stringify(tasks));localStorage.setItem('imxTaskFolders',JSON.stringify(folders));render();renderDashboard();renderFolders();refreshFolderSelect();renderProjects();if($('ganttView').classList.contains('active'))renderGantt()}
function persistNotes(){localStorage.setItem('imxSimpleNotes',JSON.stringify(notes));renderNotes()}
function refreshFolderSelect(){const el=$('folder');if(el){const current=el.value;el.innerHTML='<option value="">No folder</option>'+folders.map(f=>`<option value="${esc(f.id)}">${esc(f.name)}</option>`).join('');if(folders.some(f=>f.id===current))el.value=current}refreshNoteFolderSelect()}
function refreshNoteFolderSelect(){for(const id of ['noteFolder','noteFolderFilter','inputNoteFolder']){const el=$(id);if(!el)continue;const current=el.value;const all=id==='noteFolderFilter'?'<option value="all">All folders</option>':'<option value="">General / no folder</option>';el.innerHTML=all+folders.map(f=>`<option value="${esc(f.id)}">${esc(f.name)}</option>`).join('');if([...el.options].some(o=>o.value===current))el.value=current;else if(id==='noteFolderFilter')el.value='all'}}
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
 $('levelNames').innerHTML=levelNames.map((name,i)=>`<label class="level-name-item"><small>${i+1}.</small><input aria-label="Level name ${i+1}" value="${esc(name)}" ${i===0?'readonly':''} oninput="levelNames[${i}]=this.value;renderSubEdit()"></label>`).join('');
 $('detailTreeTitle').textContent=`Task Details · ${count} Levels`;
 $('addSub').textContent=`＋ Add ${levelNames[1]||'Subtask'}`;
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
  return `<div class="tree-editor-node level-${Math.min(depth+1,20)}"><div class="tree-editor-meta">${esc(levelNames[depth]||`Level ${depth+1}`)} · Level ${depth+1}</div><div class="tree-editor-fields"><input placeholder="${esc(levelNames[depth]||'Task detail')} name" value="${esc(node.title)}" oninput="setTreeValue(${JSON.stringify(path)},'title',this.value)"><input placeholder="Description / notes (optional)" value="${esc(node.detail||'')}" oninput="setTreeValue(${JSON.stringify(path)},'detail',this.value)"><input placeholder="PIC (optional)" value="${esc(node.pic||'')}" oninput="setTreeValue(${JSON.stringify(path)},'pic',this.value)"><div class="detail-dates"><label>Start date<input type="date" min="1900-01-01" max="2200-12-31" value="${esc(node.start||'')}" oninput="setTreeValue(${JSON.stringify(path)},'start',this.value)"></label><label>Deadline<input type="date" min="1900-01-01" max="2200-12-31" value="${esc(node.due||'')}" oninput="setTreeValue(${JSON.stringify(path)},'due',this.value)"></label></div><button type="button" class="small" onclick="removeTreeNode(JSON.parse(decodeURIComponent('${pathArg}')))">Delete</button></div>${editorDocumentPanel(node)}${canAdd?`<div class="tree-editor-actions"><button type="button" class="small" onclick="addTreeNode(JSON.parse(decodeURIComponent('${pathArg}')))">＋ Add ${esc(levelNames[depth+1]||'Next level')}</button></div>`:''}${node.children?.length?renderTreeEditor(node.children,depth+1,path):canAdd?`<div class="subsub-empty">No ${esc(levelNames[depth+1]||'next-level details')} yet.</div>`:''}</div>`;
 }).join('');
}
function renderSubEdit(){
 syncTaskProjectTarget();
 $('rootDocuments').innerHTML=editorDocumentPanel(null);
 $('subEdit').innerHTML=subs.length?renderTreeEditor(subs,1):'<div class="subsub-empty" style="padding:12px 2px">No task details yet. Add detail levels if needed.</div>';
}
function reset(){
 editorDocuments.clear();
 clearTimeout(draftTimer);$('form').reset();$('id').value='';$('formError').classList.add('hidden');subs=[];levelNames=DEFAULT_LEVEL_NAMES.slice(0,3);
 $('levelCount').value=3;$('formTitle').textContent='Add Task';$('delete').classList.add('hidden');
 renderLevelNames();
}

function edit(id){
 const raw = tasks.find(x => String(x.id) === String(id));
 if (!raw) {
   console.warn('Task not found for id:', id);
   return;
 }
 editorDocuments.clear();
 const t = normalizeTaskTree(raw);
 if ($('inputProjectSection')) $('inputProjectSection').open = true;
 $('id').value = String(t.id);
 $('title').value = t.title || '';
 $('project').value = t.project || '';
 refreshFolderSelect();
 $('folder').value = t.folderId ? String(t.folderId) : '';
 $('pic').value = t.pic || '';
 $('taskStart').value = t.start || t.gantt_start || '';
 $('due').value = t.due || t.deadline || '';
 $('status').value = t.status || 'Open';
 $('note').value = t.note || t.description || '';
 subs = JSON.parse(JSON.stringify(t.subs || []));
 levelNames = (t.levelNames || DEFAULT_LEVEL_NAMES.slice(0, 3)).slice(0, 20);
 if ($('levelCount')) $('levelCount').value = levelNames.length;
 $('formTitle').textContent = 'Edit Task';
 $('delete').classList.remove('hidden');
 clearTimeout(draftTimer);
 $('formError').classList.add('hidden');
 showView('inputView');
 renderLevelNames();
 renderSubEdit();
 if ($('form')) $('form').scrollIntoView({ behavior: 'smooth', block: 'start' });
}
function toggleTask(id,done){let t=tasks.find(x=>String(x.id)===String(id));if(!t)return;const now=stamp();t.status=done?'Done':'In Progress';t.updated=now;t.note=((t.note||'').trim()+'\n['+now+'] Status changed to '+t.status+'.').trim();persist()}
function findNodeByPath(tid,path){
 const t=tasks.find(x=>String(x.id)===String(tid));if(!t)return null;
 let list=t.subs||[],node=null;
 for(const index of path){node=list?.[index];if(!node)return null;list=node.children||[]}
 return node;
}
function toggleTreeNode(tid,path,done){
 const node=findNodeByPath(tid,path);if(!node)return;node.done=done;
 const t=tasks.find(x=>String(x.id)===String(tid));t.updated=stamp();persist();
}
function renderTreeChecklist(t,nodes,depth=1,parentPath=[]){
 if(!nodes?.length)return '';
 return nodes.map((node,index)=>{
  const path=[...parentPath,index],pathArg=encodeURIComponent(JSON.stringify(path));
  const hasChildren=!!node.children?.length,done=node.done?'subsub-done':'';
  const metaParts=[];
  if(node.pic) metaParts.push(`<span class="sub-pic-badge">PIC: ${esc(node.pic)}</span>`);
  if(node.start) metaParts.push(`<span class="sub-due-badge">Start: ${esc(projectDate(node.start))}</span>`);
  if(node.due) metaParts.push(`<span class="sub-due-badge">Deadline: ${esc(node.due)}</span>`);
  const metaHtml=metaParts.length?`<span class="sub-meta-wrap">${metaParts.join('')}</span>`:'';
  return `<div class="tree-display-node ${done}" style="--depth:${Math.min(depth-1,12)}"><input type="checkbox" ${node.done?'checked':''} aria-label="${esc(levelNamesForTask(t,depth))} completed" onchange="toggleTreeNode(${jsArg(t.id)},JSON.parse(decodeURIComponent('${pathArg}')),this.checked)"><div class="tree-display-content"><div class="tree-display-title"><span><strong>${esc(node.title||'Unnamed '+levelNamesForTask(t,depth))}</strong></span>${metaHtml}</div>${node.detail?`<div class="tree-display-detail">${esc(node.detail)}</div>`:''}${attachmentButton(t.id,node.id,node.attachments)}${hasChildren?`<div class="tree-display-children">${renderTreeChecklist(t,node.children,depth+1,path)}</div>`:''}</div></div>`;
 }).join('');
}
function levelNamesForTask(t,depth){return (t.levelNames||DEFAULT_LEVEL_NAMES)[depth]||`Level ${depth+1}`}

function renderTaskCard(t){
 t=normalizeTaskTree(t);
 const folderName=folders.find(f=>String(f.id)===String(t.folderId))?.name||'No folder';
 return `<article class="task ${t.status==='Done'?'done':''}"><div class="taskrow"><input type="checkbox" ${t.status==='Done'?'checked':''} aria-label="Mark complete" onchange="toggleTask(${jsArg(t.id)},this.checked)"><div class="grow"><div class="tasktitle">${esc(t.title)}</div><div class="task-meta-chips"><span>${esc(t.project||'No project')}</span><span>PIC: ${esc(t.pic||'Unassigned')}</span><span class="${t.status!=='Done'&&t.due&&t.due<localDate()?'late':t.due===localDate()?'today':''}">${dueLabel(t)}</span></div></div><span class="tag status-tag status-${esc(t.status.toLowerCase().replace(/\s+/g,'-'))}">${esc(t.status)}</span></div>${attachmentButton(t.id,null,t.attachments)}${t.note?`<div class="meta">${esc(t.note)}</div>`:''}${(t.subs||[]).length?`<details class="task-details" data-task-details="${esc(t.id)}" ${openTaskDetails.has(t.id)?'open':''}><summary>View work details · ${countNodes(t.subs)} details</summary><div class="subtasks">${renderTreeChecklist(t,t.subs,1)}</div></details>`:''}<div class="last">Last Update: ${esc(t.updated||'—')}</div><div class="actions"><label class="task-status-label">Status <select aria-label="Status ${esc(t.title)}" onchange="changeTaskStatus(${jsArg(t.id)},this.value)">${['Open','In Progress','Review','Done'].map(v=>`<option ${t.status===v?'selected':''}>${purposeLabel(v)}</option>`).join('')}</select></label><button type="button" class="small" onclick="edit(${jsArg(t.id)});showView('inputView')">Edit task</button>${t.status==='Done'?`<button type="button" class="small blue" onclick="reopenTask(${jsArg(t.id)})">Reopen to Progress</button><button type="button" class="small" onclick="reviseTask(${jsArg(t.id)})">＋ Revision / Add-on</button>`:''}</div></article>`;
}

function render(){
 let q=$('search').value.toLowerCase(),f=$('filter').value;
 let matches=tasks.filter(t=>(f==='all'||t.status===f||(f==='working'&&['In Progress','Review'].includes(t.status)))&&t.status!=='Done'&&[t.title,t.project,t.pic,t.note,JSON.stringify(t.subs||[])].join(' ').toLowerCase().includes(q));
 let doneQ=($('doneSearch')?.value||'').toLowerCase();let done=tasks.filter(t=>t.status==='Done'&&[t.title,t.project,t.pic,t.note,JSON.stringify(t.subs||[])].join(' ').toLowerCase().includes(doneQ));let active=matches.filter(t=>matchesDeadline(t,deadlineFilter));
 active.sort((a,b)=>$('sortTasks')?.value==='title'?a.title.localeCompare(b.title,'en'):(a.due||'9999').localeCompare(b.due||'9999'));
 if($('resultSummary'))$('resultSummary').textContent=active.length+' tasks displayed · '+tasks.filter(t=>t.status!=='Done').length+' active tasks';
 const card=t=>renderTaskCard(t);
 const visibleByFolder=folders.map(folder=>({key:folder.id,name:folder.name,tasks:active.filter(t=>String(t.folderId)===String(folder.id))})).filter(g=>g.tasks.length);
 const unassigned=active.filter(t=>!t.folderId||!folders.some(f=>String(f.id)===String(t.folderId)));
 if(unassigned.length)visibleByFolder.push({key:'__unassigned__',name:'No Folder',tasks:unassigned});
 const isSearching = !!q || f !== 'all' || deadlineFilter!=='all';
 $('list').innerHTML=visibleByFolder.length?visibleByFolder.map(group=>{
   const folderKey='folder::'+group.key,folderCollapsed=!expandedProgressGroups.has(folderKey)&&!isSearching;
   const projects={};group.tasks.forEach(t=>{const name=t.project||'No project';(projects[name]??=[]).push(t)});
   const children=Object.entries(projects).map(([name,projectTasks])=>{
     const projectKey=folderKey+'::project::'+name,projectCollapsed=!expandedProgressGroups.has(projectKey)&&!isSearching;
     return `<div class="progress-project" id="progress-project-${encodeURIComponent(group.key)}-${encodeURIComponent(name).replace(/'/g,'%27')}">${groupButton(projectKey,esc(name),projectTasks.length+' tasks','progress-project',projectCollapsed)}${projectCollapsed?'':`<div class="progress-project-body">${projectTasks.map(card).join('')}</div>`}</div>`;
   }).join('');
   return `<section class="progress-folder" id="progress-folder-${encodeURIComponent(group.key)}">${groupButton(folderKey,`Folder: ${esc(group.name)}`,group.tasks.length+' tasks','progress-folder',folderCollapsed)}${folderCollapsed?'':`<div class="progress-folder-body">${children}</div>`}</section>`;
 }).join(''):'<div class="empty"><strong>No matching tasks found</strong>Try different keywords or reset filters.<br><button type="button" onclick="clearTaskFilters()">Reset filter</button> <button type="button" class="blue" onclick="startNewTask()">＋ Add task</button></div>';
 $('doneCount').textContent=tasks.filter(t=>t.status==='Done').length+' tasks';
 $('navDoneCount').textContent=tasks.filter(t=>t.status==='Done').length;
 $('doneList').innerHTML=done.length?done.map(card).join(''):'<div class="empty">No completed tasks yet.</div>';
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
function reopenTask(id){let t=tasks.find(x=>String(x.id)===String(id));if(!t)return;t.status='In Progress';t.note=((t.note||'').trim()+'\n['+stamp()+'] Task reopened for revision/add-on.').trim();t.updated=stamp();persist()}
function reviseTask(id){let t=tasks.find(x=>String(x.id)===String(id));if(!t)return;edit(id);$('status').value='In Progress';$('note').value=((t.note||'').trim()+'\n['+stamp()+'] Work revision/add-on: ').trim();showView('inputView');$('note').focus()}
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
  const path=[...parents,{id:node.id,name:node.title||'Unnamed'}];
  for(const file of node.attachments||[])rows.push({taskId:task.id,nodeId:node===task?'':node.id,file,taskStatus:task.status,project:task.project||'No project',owner:node.title,path,folderId:folderNames.has(task.folderId)?task.folderId:'',folder:folderNames.get(task.folderId)||'No folder'});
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
 const location=detail.length?detail.map(part=>esc(part.name)).join(' <span aria-hidden="true">›</span> '):'Directly on main task';
 return `<button type="button" class="reg-file" data-attachments-task="${esc(row.taskId)}" data-attachments-node="${esc(row.nodeId)}" data-register-file="${esc(f.id)}" title="Open attachment · ${esc(f.name)}"><span class="reg-type" aria-hidden="true">${esc(type)}</span><span class="reg-file-info"><strong>${esc(f.name)}</strong><span class="reg-position"><b>Upload location</b>${location}</span></span><small>${esc(purposeLabel(f.purpose))}</small></button>`;
}
function registerWorkGroups(rows){
 const groups=new Map();
 for(const row of rows){
  if(!groups.has(row.taskId))groups.set(row.taskId,[]);
  groups.get(row.taskId).push(row);
 }
 return [...groups.values()].sort(([a],[b])=>a.folder.localeCompare(b.folder,'en')||a.project.localeCompare(b.project,'en')||a.path[0].name.localeCompare(b.path[0].name,'en'));
}
function registerSection(files){
 const work=files[0],status={Open:'Not Started','In Progress':'In Progress',Review:'In Review',Done:'Completed'}[work.taskStatus]||'';
 const sorted=[...files].sort((a,b)=>a.path.slice(1).map(p=>p.name).join('/').localeCompare(b.path.slice(1).map(p=>p.name).join('/'),'en')||a.file.name.localeCompare(b.file.name,'en'));
 return `<section class="reg-section reg-work"><div class="reg-work-head"><div><div class="reg-context"><span>Folder <b>${esc(work.folder)}</b></span><span>Project <b>${esc(work.project)}</b></span></div><div class="reg-caption">Main task</div><h3>${esc(work.path[0].name)}</h3><div class="reg-work-status">${esc(status)} · ${files.length} document${files.length!==1?'s':''}</div></div><button type="button" onclick="edit(${jsArg(work.taskId)})">Open task ↗</button></div><div class="reg-files">${sorted.map(registerFile).join('')}</div></section>`;
}
function renderRegister(){
 const q=$('docQuery').value.trim().toLowerCase(),purpose=$('docFilter').value;
 $('registerModes').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===registerMode)));
 const rows=documentRows().filter(r=>(!purpose||r.file.purpose===purpose)&&[r.file.name,r.folder,r.project,...r.path.map(p=>p.name)].join(' ').toLowerCase().includes(q));
 const target=$('registerResult');
 if(!rows.length){
  target.innerHTML=q||purpose?'<div class="empty"><strong>No matching documents found.</strong><button onclick="openRegister(&quot;&quot;)">Reset filter</button></div>':'<div class="empty"><strong>No documents yet.</strong>Open a task or subtask and select Attachments to add files or links.<br><button type="button" onclick="openStatusList(&quot;all&quot;)">Open tasks</button></div>';
  return;
 }
 const groups=registerWorkGroups(rows);
 target.innerHTML=`<div class="register-total">${rows.length} documents · ${groups.length} tasks</div><div class="reg-tree" data-layout="${registerMode}">${groups.map(registerSection).join('')}</div>`;
}
$('docFilter').insertAdjacentHTML('beforeend',DOCUMENT_PURPOSES.map(p=>`<option value="${p}">${purposeLabel(p)}</option>`).join(''));
$('docFilter').onchange=renderRegister;$('docQuery').oninput=renderRegister;
function renderDashboard(){
 const docs=documentRows();
 $('issueCounts').innerHTML=DOCUMENT_PURPOSES.map(p=>`<button type="button" onclick="openRegister(${jsArg(p)})"><span>${p}</span><strong>${docs.filter(r=>r.file.purpose===p).length}</strong></button>`).join('');

 const total=tasks.length,done=tasks.filter(t=>t.status==='Done').length,open=tasks.filter(t=>t.status==='Open').length,doing=tasks.filter(t=>t.status==='In Progress'||t.status==='Review').length;
 $('statTotal').textContent=total-done;$('statOpen').textContent=open;$('statDoing').textContent=doing;$('statDone').textContent=done;
 const pct=total?Math.round(tasks.reduce((a,t)=>a+taskPct(t),0)/total):0;
 $('overallPct').textContent=pct+'%';$('overallDonut').style.setProperty('--angle',(pct*3.6)+'deg');$('overallDescription').textContent=total?`${pct}% average progress across ${total} tasks. ${done} completed and ${total-done} remaining.`:'No tasks to calculate yet.';
 const progressOf=arr=>arr.length?Math.round(arr.reduce((a,t)=>a+taskPct(t),0)/arr.length):0;
 const folderGroups=folders.map(f=>({id:f.id,name:f.name,description:f.description||'',arr:tasks.filter(t=>t.folderId===f.id)}));
 const unassigned=tasks.filter(t=>!t.folderId||!folders.some(f=>f.id===t.folderId));
 if(unassigned.length)folderGroups.push({id:'__none__',name:'No Folder',description:'Tasks not assigned to any folder',arr:unassigned});
 $('dashboardFolderCount').textContent=folderGroups.length+' folder'+(folderGroups.length!==1?'s':'');
 $('folderDashboard').innerHTML=folderGroups.length?folderGroups.map(folder=>{
   const arr=folder.arr,p=progressOf(arr),projectMap={};arr.forEach(t=>{const key=t.project||'No project';(projectMap[key]??=[]).push(t)});const projects=Object.entries(projectMap).sort((a,b)=>a[0].localeCompare(b[0]));
   const doneTasks=arr.filter(t=>t.status==='Done').length;
   const projectRows=projects.length?projects.map(([name,items])=>{const pp=progressOf(items),allDone=items.every(t=>t.status==='Done');return `<button type="button" class="dash-project-row" onclick="openProgressForProject(decodeURIComponent('${encodeURIComponent(folder.id).replace(/'/g,'%27')}'),decodeURIComponent('${encodeURIComponent(name).replace(/'/g,'%27')}'),${allDone})"><span class="dash-project-name"><span class="dash-project-marker"></span><span>${esc(name)}</span></span><span class="dash-project-progress"><span class="dash-project-track"><i style="width:${pp}%"></i></span><strong>${pp}%</strong></span><span class="dash-project-meta">${items.length} tasks · ${items.filter(t=>t.status==='Done').length} completed</span><span class="dash-row-chevron">›</span></button>`}).join(''):'<div class="dash-folder-empty">No projects in this folder yet.</div>';
   return `<article class="dash-folder-card"><button type="button" class="dash-folder-heading" onclick="openProgressForFolder(decodeURIComponent('${encodeURIComponent(folder.id).replace(/'/g,'%27')}'))"><span class="dash-folder-icon">▤</span><span class="dash-folder-title-wrap"><strong>${esc(folder.name)}</strong><small>${esc(folder.description||'Work folder')}</small></span><span class="dash-folder-open">View progress <b>↗</b></span></button><div class="dash-folder-summary"><div class="dash-folder-donut" role="img" aria-label="Progress folder ${esc(folder.name)} ${p}%" style="--folder-angle:${p*3.6}deg"><strong>${p}%</strong></div><div class="dash-folder-bar-wrap"><div class="dash-folder-stats"><span>${arr.length} tasks</span><span>${projects.length} projects</span><span>${doneTasks} completed</span></div></div></div><div class="dash-project-list">${projectRows}</div></article>`;
 }).join(''):'<div class="empty">No folders to display yet.</div>';
 let attention=tasks.filter(t=>t.status!=='Done').sort((a,b)=>(a.due||'9999').localeCompare(b.due||'9999')).slice(0,4);
 $('attentionCount').textContent=attention.length+' tasks';
 $('attentionList').innerHTML=attention.length?attention.map(t=>{const folderName=folders.find(f=>String(f.id)===String(t.folderId))?.name||'No folder';const due=t.due?new Date(t.due+'T00:00:00').toLocaleDateString('en-US',{day:'numeric',month:'short',year:'numeric'}):'No deadline';return `<div class="dash-attention-item"><div class="dash-attention-dot"></div><div class="grow"><strong>${esc(t.title)}</strong><div class="dash-attention-meta">${esc(t.project||'No project')} · ${esc(folderName)}</div><div class="dash-attention-meta">PIC: ${esc(t.pic||'Unassigned')} · <span class="${t.due && t.due<localDate()?'due-late':''}">${dueLabel(t)}</span></div></div><span class="tag status-tag status-${esc(t.status.toLowerCase().replace(/\s+/g,'-'))}">${esc(t.status)}</span><button type="button" class="dash-edit-task" aria-label="Edit ${esc(t.title)}" onclick="edit(${jsArg(t.id)});showView('inputView')">Edit</button></div>`}).join(''):'<div class="dash-no-attention">No active tasks requiring attention.</div>';
}
function renderNotes(){if(!$('notesList'))return;const q=($('noteSearch').value||'').trim().toLowerCase(),filter=$('noteFolderFilter').value;const list=notes.filter(n=>(filter==='all'||(n.folderId||'')===filter)&&[n.title,n.body,n.project,folders.find(f=>String(f.id)===String(n.folderId))?.name].join(' ').toLowerCase().includes(q)).sort((a,b)=>(b.updatedAt||'').localeCompare(a.updatedAt||''));$('notesCount').textContent=notes.length+' notes';$('navNotesCount').textContent=notes.length;$('notesList').innerHTML=list.length?list.map(n=>`<article class="note-card"><div class="note-card-head"><div class="grow"><h3>${esc(n.title)}</h3><div class="note-meta">${esc(folders.find(f=>String(f.id)===String(n.folderId))?.name||'General')} · ${n.project?esc(n.project)+' · ':''}Updated ${esc(n.updatedAt||'—')}</div></div></div><div class="note-body">${esc(n.body)}</div><div class="actions"><button type="button" class="small" onclick="editNote(${jsArg(n.id)})">Edit</button><button type="button" class="small" onclick="deleteNote(${jsArg(n.id)})">Delete</button></div></article>`).join(''):'<div class="empty">No matching notes found. Add your first note above.</div>'}
function editNote(id){const n=notes.find(x=>String(x.id)===String(id));if(!n)return;showView('inputView');$('inputNoteSection').open=true;$('inputNoteId').value=n.id;$('inputNoteTitle').value=n.title;$('inputNoteFolder').value=n.folderId||'';$('inputNoteProject').value=n.project||'';$('inputNoteBody').value=n.body;$('inputNoteForm').querySelector('button[type=submit]').textContent='Save Changes';$('inputNoteForm').scrollIntoView({behavior:'smooth',block:'start'});$('inputNoteTitle').focus()}
function resetInputNoteForm(){if(!$('inputNoteForm'))return;$('inputNoteForm').reset();$('inputNoteId').value='';$('inputNoteForm').querySelector('button[type=submit]').textContent='＋ Save Note';refreshNoteFolderSelect()}
function deleteNote(id){const n=notes.find(x=>String(x.id)===String(id));if(!n||!confirm(`Delete note "${n.title}"?`))return;notes=notes.filter(x=>x.id!==id);persistNotes()}
$('noteSearch').oninput=renderNotes;$('noteFolderFilter').onchange=renderNotes;
$('inputNoteForm').onsubmit=e=>{e.preventDefault();if(!$('inputNoteTitle').value.trim()||!$('inputNoteBody').value.trim()){toast('Note title and content are required.');return}const id=$('inputNoteId').value||uid(),old=notes.find(n=>n.id===id);const item={id,title:$('inputNoteTitle').value.trim(),folderId:$('inputNoteFolder').value,project:$('inputNoteProject').value.trim(),body:$('inputNoteBody').value.trim(),createdAt:old?.createdAt||stamp(),updatedAt:stamp()};if(old)notes=notes.map(n=>n.id===id?item:n);else notes.unshift(item);persistNotes();resetInputNoteForm();$('inputNoteSection').open=false;showView('notesView');toast('Note saved successfully');};$('clearInputNote').onclick=resetInputNoteForm;
function resetFolderForm(){ $('folderForm').reset();$('folderId').value='';$('saveFolderBtn').textContent='＋ Add Folder';$('cancelFolderEdit').classList.add('hidden') }
function renderFolders(){if(!$('folderList'))return;$('folderCount').textContent=folders.length+' folders';const html=folders.length?folders.map(f=>`<div class="folderitem"><div class="grow"><div class="foldername">${esc(f.name)}</div><div class="meta">${esc(f.description||'No description')} · ${tasks.filter(t=>t.folderId===f.id).length} tasks</div></div><div class="actions" style="margin-top:0"><button type="button" class="small" onclick="editFolder(${jsArg(f.id)})">Edit</button><button type="button" class="small" onclick="deleteFolder(${jsArg(f.id)})">Delete</button></div></div>`).join(''):'<div class="empty">No folders yet. Add your first folder.</div>'; $('folderList').innerHTML=html; if($('inputFolderList'))$('inputFolderList').innerHTML=html}
function editFolder(id){const f=folders.find(x=>x.id===id);if(!f)return;showView('inputView');if($('inputFolderSection'))$('inputFolderSection').open=true;$('folderId').value=f.id;$('folderName').value=f.name;$('folderDescription').value=f.description||'';$('saveFolderBtn').textContent='Save Changes';$('cancelFolderEdit').classList.remove('hidden');$('folderForm').scrollIntoView({behavior:'smooth',block:'start'})}
function deleteFolder(id){const f=folders.find(x=>x.id===id);if(!f)return;if(!confirm(`Delete folder "${f.name}"? Contained tasks will not be deleted, but will become unassigned.`))return;tasks.forEach(t=>{if(t.folderId===id)t.folderId=''});projectRecords.forEach(p=>{if(p.folderId===id)p.folderId=''});localStorage.setItem('imxProjects',JSON.stringify(projectRecords));folders=folders.filter(x=>x.id!==id);persist();resetFolderForm()}
$('folderForm').onsubmit=e=>{e.preventDefault();const id=$('folderId').value,name=$('folderName').value.trim(),description=$('folderDescription').value.trim();if(!name)return;if(folders.some(f=>f.name.toLowerCase()===name.toLowerCase()&&f.id!==id)){alert('Folder name already exists. Please choose a different name.');return}if(id){folders=folders.map(f=>f.id===id?{...f,name,description}:f)}else{folders.push({id:uid(),name,description})}persist();resetFolderForm();toast('Folder saved successfully')};
$('cancelFolderEdit').onclick=resetFolderForm;
function setMenu(open){$('mainNav').classList.toggle('menu-open',open);$('menuSwitch').setAttribute('aria-expanded',String(open))}
$('menuSwitch').onclick=()=>setMenu($('menuSwitch').getAttribute('aria-expanded')!=='true');
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('mainNav').classList.contains('menu-open')){setMenu(false);$('menuSwitch').focus()}});
function openStatusList(status){if(status==='Done'){$('doneSearch').value='';showView('doneView')}else{clearTaskFilters();$('filter').value=status;showView('progressView');expandAllProgress()}}
function showView(id){setMenu(false);if(!$(id)?.classList.contains('active'))window.scrollTo(0,0);if($('pageName'))$('pageName').textContent=({registerView:'Document Register',dashboardView:'Dashboard',inputView:'Add & Manage',progressView:'Tasks',notesView:'Notes',doneView:'Done',foldersView:'Folders',projectsView:'Project Tracking',ganttView:'Gantt Chart'})[id]||'Workspace';document.querySelectorAll('.navbtn').forEach(b=>{if(b.dataset.view===id)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')});document.querySelectorAll('.view').forEach(v=>v.classList.toggle('active',v.id===id));document.querySelectorAll('.navbtn').forEach(b=>b.classList.toggle('active',b.dataset.view===id));if(id==='inputView')syncTaskProjectTarget();if(id==='dashboardView')renderDashboard();if(id==='progressView'||id==='doneView')render();if(id==='foldersView')renderFolders();if(id==='notesView')renderNotes();if(id==='projectsView')renderProjects();if(id==='ganttView')renderGantt();if(id==='registerView')renderRegister()}
document.querySelectorAll('.navbtn').forEach(b=>b.addEventListener('click',()=>showView(b.dataset.view)));
$('addSub').onclick=()=>addTreeNode([]);
$('addLevel').onclick=()=>{const count=Math.max(2,Math.min(20,Number($('levelCount').value)||3));if(count>=20){alert('Maximum 20 subtask levels.');return}levelNames.push(`Subtask level ${levelNames.length}`);$('levelCount').value=levelNames.length;renderLevelNames()};
$('levelCount').onchange=()=>{const required=Math.max(2,treeDepth(subs)+1);if(Number($('levelCount').value)<required){$('levelCount').value=levelNames.length;toast('Details still exist at level '+required+'. Please delete or move those details first.');return}const count=Math.max(2,Math.min(20,Number($('levelCount').value)||3));levelNames=levelNames.slice(0,count);while(levelNames.length<count)levelNames.push(`Subtask level ${levelNames.length}`);renderLevelNames()};
function invalidSchedule(node){
 if([node.start,node.due].some(d=>d&&dateNumber(d)===null))return node.title+' · Please use dates between 1900 and 2200.';
 if(node.start&&node.due&&node.start>node.due)return node.title+' · Deadline must be on or after start date.';
 for(const child of node.children||[]){const error=invalidSchedule(child);if(error)return error}
 return '';
}
$('form').onsubmit=e=>{e.preventDefault();if(!$('title').value.trim()){formError('Task name is required.');$('title').focus();return}if(hasBlankNode(subs)){formError('Please provide a name for each detail or remove unused rows.');return} const scheduleError=invalidSchedule({title:$('title').value,start:$('taskStart').value,due:$('due').value,children:subs});if(scheduleError){formError(scheduleError);return} $('formError').classList.add('hidden');let id=$('id').value||uid(),old=tasks.find(t=>String(t.id)===String(id));let t={...(old||{}),id,title:$('title').value.trim(),project:$('project').value.trim(),folderId:$('folder').value,pic:$('pic').value.trim(),start:$('taskStart').value,due:$('due').value,status:$('status').value,note:$('note').value.trim(),updated:stamp(),attachments:editorDocuments.get(null)??old?.attachments??[],levelNames:levelNames.slice(),subs:mergeNodeAttachments(subs,old?.subs||[]).map(s=>normalizeNode(s))};if(old)tasks=tasks.map(x=>String(x.id)===String(id)?t:x);else tasks.unshift(t);persist();discardDraft();reset();clearTaskFilters();showView('progressView');expandAllProgress();toast('Task saved successfully')};
$('clear').onclick=()=>{if(($('title').value||subs.length)&&!confirm('Clear form and task draft?'))return;discardDraft();reset()};$('delete').onclick=()=>{let id=$('id').value;if(id&&confirm('Delete task and all its subtasks?')){tasks=tasks.filter(t=>String(t.id)!==String(id));persist();reset()}};
$('search').oninput=render;$('filter').onchange=render;$('doneSearch').oninput=render;
$('import').onclick=()=>$('file').click();$('file').onchange=async e=>{try{if(!e.target.files?.[0])return;let d=JSON.parse(await e.target.files[0].text());validateWorkspaceImport(d);const validArray=Array.isArray(d),validBackup=d&&typeof d==='object'&&Array.isArray(d.tasks);if(!validArray&&!validBackup)throw Error('Invalid format. Please use an Infimech JSON backup.');if(confirm('Import will replace existing tasks'+(validBackup?', folders, notes, and project tracking':' and project tracking')+'. Continue?')){await restoreAttachmentBackup(d);tasks=validArray?d:d.tasks;if(validBackup){if(Array.isArray(d.folders))folders=d.folders;if(Array.isArray(d.notes))notes=d.notes;projectRecords=Array.isArray(d.projects)?d.projects:[]}else{projectRecords=[]}localStorage.setItem('imxProjects',JSON.stringify(projectRecords));selectedProjectKey=null;tasks=tasks.map(t=>normalizeTaskTree(t));persist();persistNotes();reset()}}catch(err){alert('Import failed: '+err.message)}e.target.value=''};
try{tasks=JSON.parse(localStorage.getItem('imxSimpleTasks'))||seed}catch(e){tasks=seed}try{folders=JSON.parse(localStorage.getItem('imxTaskFolders'))||defaultFolders}catch(e){folders=defaultFolders}try{notes=JSON.parse(localStorage.getItem('imxSimpleNotes'))||[]}catch(e){notes=[]}tasks=tasks.map(t=>({...normalizeTaskTree(t),folderId:t.folderId||''}));refreshFolderSelect();render();reset();renderDashboard();renderFolders();renderNotes();

function toast(message){const el=$('toast');el.textContent='✓ '+message;el.classList.add('visible');clearTimeout(window.toastTimer);window.toastTimer=setTimeout(()=>el.classList.remove('visible'),3000)}
document.querySelectorAll('.field').forEach(field=>{const label=field.querySelector('label'),input=field.querySelector('input,select,textarea');if(label&&input?.id)label.htmlFor=input.id});
if(!localStorage.getItem('imxSimpleTasks'))$('demoNotice').classList.remove('hidden');
$('todayLabel').textContent=new Date().toLocaleDateString('en-US',{weekday:'long',day:'numeric',month:'long',year:'numeric'});
document.querySelector('[data-view="dashboardView"]').setAttribute('aria-current','page');

function localDate(date=new Date()){return date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0')+'-'+String(date.getDate()).padStart(2,'0')}
function matchesDeadline(t,filter){const today=localDate();const end=new Date();end.setDate(end.getDate()+7);if(filter==='late')return !!t.due&&t.due<today;if(filter==='today')return t.due===today;if(filter==='week')return !!t.due&&t.due>today&&t.due<=localDate(end);return true}
function countNodes(nodes){return (nodes||[]).reduce((a,n)=>a+1+countNodes(n.children),0)}
function treeDepth(nodes){return (nodes||[]).length?1+Math.max(...nodes.map(n=>treeDepth(n.children))):0}
function hasBlankNode(nodes){return (nodes||[]).some(n=>!n.title.trim()||hasBlankNode(n.children))}
function dueLabel(t){if(!t.due)return 'No deadline';const label=new Date(t.due+'T00:00:00').toLocaleDateString('en-US',{day:'numeric',month:'short',year:'numeric'});return esc((t.status!=='Done'&&t.due<localDate()?'Overdue · ':t.due===localDate()?'Today · ':'Deadline · ')+label)}
function clearTaskFilters(){deadlineFilter='all';$('sortTasks').value='due';$('search').value='';$('filter').value='all';document.querySelectorAll('[data-due]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.due==='all'));render()}
function focusInputSection(section,field){showView('inputView');['inputProjectSection','inputFolderSection','inputNoteSection'].forEach(id=>$(id).open=id===section);$(section).scrollIntoView({behavior:'smooth',block:'start'});$(field).focus({preventScroll:true})}
function startNewTask(){if($('title').value.trim()||subs.length){writeDraft();$('draftNotice').classList.remove('hidden')}reset();focusInputSection('inputProjectSection','title')}
function formError(message){$('formError').textContent=message;$('formError').classList.remove('hidden')}
function writeDraft(){if(draftPaused)return;try{if(!$('title').value.trim()&&!subs.length&&!editorDocuments.size)return;const fields={};['id','title','project','folder','pic','taskStart','due','status','note'].forEach(id=>fields[id]=$(id).value);localStorage.setItem('imxTaskDraft',JSON.stringify({fields,subs,levelNames,documents:[...editorDocuments],savedAt:stamp()}));$('draftStatus').textContent='Draft saved · '+new Date().toLocaleTimeString('en-US',{hour:'2-digit',minute:'2-digit'});}catch(e){$('draftStatus').textContent='Draft not saved. Check browser storage space.'}}
function scheduleDraft(){clearTimeout(draftTimer);draftTimer=setTimeout(writeDraft,500)}
function discardDraft(){clearTimeout(draftTimer);try{localStorage.removeItem('imxTaskDraft')}catch(e){}$('draftNotice').classList.add('hidden');$('draftStatus').textContent='Ready to create task.'}
function restoreDraft(){try{const d=JSON.parse(localStorage.getItem('imxTaskDraft'));if(!d||!d.fields)return;draftPaused=true;$('taskStart').value=tasks.find(t=>t.id===d.fields.id)?.start||'';editorDocuments=new Map(d.documents||[]);Object.entries(d.fields).forEach(([id,v])=>{if($(id))$(id).value=v});subs=(d.subs||[]).map(n=>normalizeNode(n));levelNames=d.levelNames||DEFAULT_LEVEL_NAMES.slice(0,3);$('levelCount').value=levelNames.length;renderLevelNames();$('formTitle').textContent=d.fields.id?'Edit Task':'Add Task';$('delete').classList.toggle('hidden',!d.fields.id);$('draftNotice').classList.add('hidden');$('draftStatus').textContent='Draft restored.';draftPaused=false;toast('Draft restored');}catch(e){draftPaused=false;toast('Draft cannot be read.')}}
let undoAction=null;
function offerUndo(message,action){undoAction=action;$('undoMessage').textContent=message;$('undoBanner').classList.remove('hidden')}
function performUndo(){if(undoAction){undoAction();undoAction=null;$('undoBanner').classList.add('hidden');toast('Changes reverted')}}
function changeTaskStatus(id,status){const task=tasks.find(t=>String(t.id)===String(id));if(!task)return;const previous={status:task.status,updated:task.updated};task.status=status;task.updated=stamp();persist();offerUndo('Status changed to '+status,()=>{const current=tasks.find(t=>String(t.id)===String(id));if(current){Object.assign(current,previous);persist()}})}
// Keep status checkbox behavior, adding a reversible action.
const originalToggleTask=toggleTask;
toggleTask=function(id,done){const t=tasks.find(t=>String(t.id)===String(id));if(!t)return;const previous={status:t.status,note:t.note,updated:t.updated};originalToggleTask(id,done);offerUndo(done?'Task moved to Completed.':'Task returned to Tasks.',()=>{const current=tasks.find(t=>String(t.id)===String(id));if(current){Object.assign(current,previous);persist()}})};
$('delete').onclick=()=>{const id=$('id').value,index=tasks.findIndex(t=>String(t.id)===String(id));if(index<0||!confirm('Delete task and all its work details?'))return;const removed=tasks[index];tasks.splice(index,1);persist();discardDraft();reset();showView('progressView');offerUndo('Task deleted.',()=>{if(!tasks.some(t=>t.id===removed.id)){tasks.splice(Math.min(index,tasks.length),0,removed);persist()}})};
const originalRemoveTreeNode=removeTreeNode;
removeTreeNode=function(path){const node=getNodeAt(path);if(!node)return;if((node.title||node.children?.length)&&!confirm('Delete this detail and all its sub-details?'))return;originalRemoveTreeNode(path);scheduleDraft()};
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
 $('taskProjectTarget').textContent=project?.deadline?projectDate(project.deadline)+(project.due?'':' · from task schedule'):'Unassigned';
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
function collectProjects(){const map=new Map();projectRecords.forEach(p=>map.set(projectKey(p.folderId,p.name),{...p,items:[],managed:true}));tasks.forEach(t=>{if(!String(t.project||'').trim())return;const key=projectKey(t.folderId,t.project);if(!map.has(key))map.set(key,{name:t.project.trim(),folderId:t.folderId||'',items:[],milestones:[],managed:false});map.get(key).items.push(t)});return [...map.entries()].map(([key,p])=>{const count=p.items.length,done=p.items.filter(t=>t.status==='Done').length;const pct=count?Math.round(p.items.reduce((a,t)=>a+taskPct(t),0)/count):0;const taskDates=p.items.flatMap(taskDeadlines).sort();const deadline=p.due||taskDates.at(-1)||'';const lateTasks=p.items.filter(t=>t.status!=='Done'&&t.due&&t.due<localDate()).length;const state=count&&done===count?'Completed':(deadline&&deadline<localDate())||lateTasks?'Overdue':p.items.some(t=>t.status!=='Open')?'In Progress':'Not Started';return {...p,stage:PROJECT_STAGES.includes(p.stage)?p.stage:'Preparation',key,count,done,pct,deadline,lateTasks,state}}).sort((a,b)=>(a.deadline||'9999').localeCompare(b.deadline||'9999')||a.name.localeCompare(b.name))}
function projectCommand(action,key){return `data-project-action="${action}" data-project-key="${esc(key)}"`}
function projectDate(value){return value?new Date(value+'T00:00:00').toLocaleDateString('en-US',{day:'numeric',month:'short',year:'numeric'}):'Unassigned'}
function renderProjects(){if(!$('projectGrid'))return;const all=collectProjects(),query=$('projectSearch').value.trim().toLowerCase(),state=$('projectStateFilter').value;const visible=all.filter(p=>(state==='all'||p.state===state)&&[p.name,p.client,p.owner,...p.items.map(t=>t.pic)].join(' ').toLowerCase().includes(query));$('projectStats').innerHTML=[['Total projects',all.length],['Pending',all.filter(p=>p.state!=='Completed').length],['Needs attention',all.filter(p=>p.state==='Overdue').length],['Completed',all.filter(p=>p.state==='Completed').length]].map(([label,value])=>`<div class="stat"><small>${label}</small><strong>${value}</strong></div>`).join('');$('projectResults').textContent=visible.length+' of '+all.length+' projects displayed';$('projectSuggestions').innerHTML=[...new Set(all.map(p=>p.name))].map(name=>`<option value="${esc(name)}"></option>`).join('');$('projectGrid').innerHTML=visible.length?visible.map(p=>`<article class="project-card"><div class="project-card-top"><span class="project-count-label">${esc(folders.find(f=>String(f.id)===String(p.folderId))?.name||'No folder')}</span><span class="project-state ${p.state==='Overdue'?'late':p.state==='Completed'?'done':''}">${p.state}</span></div><h3>${esc(p.name)}</h3>${renderProjectStages(p,true)}<p>${esc(p.client||'Client unassigned')} · Priority ${esc(p.priority||'Normal')}</p><div class="project-summary"><span>${p.done}/${p.count} tasks completed</span><strong>${p.pct}%</strong></div><div class="progressbar"><span style="width:${p.pct}%"></span></div><div class="project-facts"><div><small>PROJECT MANAGER</small>${esc(p.owner||'Unassigned')}</div><div><small>TARGET FINISH${!p.due&&p.deadline?' · FROM TASKS':''}</small>${esc(projectDate(p.deadline))}</div></div>${p.lateTasks?`<span class="project-state late">${p.lateTasks} tasks overdue</span>`:''}<div class="actions"><button type="button" class="blue" ${projectCommand('detail',p.key)}>View tracking</button><button type="button" ${projectCommand('edit',p.key)}>Edit project</button><button type="button" ${projectCommand('gantt',p.key)}>▥ Gantt</button></div></article>`).join(''):'<div class="empty"><strong>No matching projects found</strong>Add a project or use project names on tasks.</div>';if(selectedProjectKey)renderProjectDetail(selectedProjectKey);else $('projectDetail').classList.add('hidden')}
function renderProjectDetail(key){const p=collectProjects().find(p=>p.key===key);const target=$('projectDetail');if(!p){target.classList.add('hidden');return}selectedProjectKey=key;target.classList.remove('hidden');const milestones=p.milestones||[];target.innerHTML=`<div class="project-detail-head"><div><div class="dash-kicker">PROJECT DETAIL</div><h2>${esc(p.name)}</h2><span class="project-state">${p.state}</span></div><div class="actions" style="margin:0"><button type="button" ${projectCommand('edit',key)}>Edit project</button><button type="button" class="blue" ${projectCommand('task',key)}>＋ Project Task</button><button type="button" aria-label="Close project detail" ${projectCommand('close',key)}>×</button></div></div><p class="project-detail-note">${esc(p.description||'No scope notes or project updates yet.')}</p><div class="project-timeline">Start: <strong>${esc(projectDate(p.start))}</strong> &nbsp; → &nbsp; Target: <strong>${esc(projectDate(p.deadline))}</strong>${!p.due&&p.deadline?' (latest task deadline)':''}</div><div class="project-summary"><span>${p.count} tasks · ${p.done} completed · ${p.lateTasks} overdue</span><strong>${p.pct}%</strong></div><div class="progressbar"><span style="width:${p.pct}%"></span></div>${renderProjectStages(p,false)}<div class="project-section-label">Additional milestones <span class="project-count-label">${milestones.filter(m=>m.done).length}/${milestones.length} achieved</span></div>${milestones.length?milestones.map(m=>`<label class="milestone-row ${m.done?'complete':''}"><input type="checkbox" ${m.done?'checked':''} data-project-milestone="${esc(m.id)}" data-project-key="${esc(key)}"><span>${esc(m.title)}</span></label>`).join(''):'<p class="helper">Add milestones via Edit Project, such as kick-off, review, and final report.</p>'}<div class="project-section-label">Project Tasks</div><div class="project-task-list">${p.items.length?p.items.map(renderTaskCard).join(''):'<div class="project-task-empty">No tasks yet. Select “＋ Project Task” to begin.</div>'}</div>`}
function openProjectEditor(key){$('projectDialog').dataset.origin=document.querySelector('.view.active')?.id||'projectsView';const p=key?collectProjects().find(p=>p.key===key):null;$('projectForm').reset();$('projectFormError').textContent='';$('projectEditKey').value=p?.key||'';$('projectEditorHeading').textContent=p?'Edit Project':'New Project';$('projectFolder').innerHTML='<option value="">No folder</option>'+folders.map(f=>`<option value="${esc(f.id)}">${esc(f.name)}</option>`).join('');for(const [field,property] of [['projectName','name'],['projectFolder','folderId'],['projectClient','client'],['projectOwner','owner'],['projectStart','start'],['projectDue','due'],['projectDescription','description']])$(field).value=p?.[property]||'';$('projectPriority').value=p?.priority||'Normal';$('projectStage').value=p?.stage||'Preparation';$('projectMilestones').value=(p?.milestones||[]).map(m=>m.title).join('\n');$('projectDialog').showModal();$('projectName').focus()}
$('projectForm').onsubmit=e=>{e.preventDefault();const name=$('projectName').value.trim(),folderId=$('projectFolder').value,oldKey=$('projectEditKey').value,key=projectKey(folderId,name),existing=collectProjects();if(!name){$('projectFormError').textContent='Project name is required.';return}if(key!==oldKey&&existing.some(p=>p.key===key)){$('projectFormError').textContent='A project with this name and folder already exists. Use Edit Project.';return}const start=$('projectStart').value,due=$('projectDue').value;if([start,due].some(d=>d&&dateNumber(d)===null)){$('projectFormError').textContent='Please use dates between 1900 and 2200.';return}if(start&&due&&start>due){$('projectFormError').textContent='Target finish date cannot be before start date.';return}const old=existing.find(p=>p.key===oldKey);const names=[...new Set($('projectMilestones').value.split('\n').map(x=>x.trim()).filter(Boolean))];const milestones=names.map(title=>(old?.milestones||[]).find(m=>m.title===title)||{id:uid(),title,done:false});const record={id:old?.id||uid(),name,folderId,client:$('projectClient').value.trim(),owner:$('projectOwner').value.trim(),priority:$('projectPriority').value,stage:$('projectStage').value,start,due,description:$('projectDescription').value.trim(),milestones,updated:stamp()};if(oldKey&&oldKey!==key){tasks.forEach(t=>{if(projectKey(t.folderId,t.project)===oldKey){t.project=name;t.folderId=folderId}});notes.forEach(n=>{if(projectKey(n.folderId,n.project)===oldKey){n.project=name;n.folderId=folderId}})}projectRecords=projectRecords.filter(p=>projectKey(p.folderId,p.name)!==oldKey);projectRecords.push(record);localStorage.setItem('imxProjects',JSON.stringify(projectRecords));selectedProjectKey=key;persist();persistNotes();$('projectDialog').close();const origin=$('projectDialog').dataset.origin;
 if(origin==='inputView'){$('project').value=name;$('folder').value=folderId;syncTaskProjectTarget();scheduleDraft()}
 else if(origin==='ganttView'){if($('ganttProject').value!=='all'||oldKey!==key){$('ganttProject').value=key}renderGantt()}
 else showView('projectsView');toast('Project saved successfully')};
$('projectSearch').oninput=renderProjects;$('projectStateFilter').onchange=renderProjects;
$('projectsView').addEventListener('click',e=>{const b=e.target.closest('[data-project-action]');if(!b)return;const key=b.dataset.projectKey,action=b.dataset.projectAction;if(action==='detail'){renderProjectDetail(key);$('projectDetail').scrollIntoView({behavior:'smooth',block:'start'})}if(action==='edit')openProjectEditor(key);if(action==='gantt'){showView('ganttView');$('ganttProject').value=key;ganttCollapsed.clear();renderGantt()}if(action==='close'){selectedProjectKey=null;$('projectDetail').classList.add('hidden')}if(action==='task'){const p=collectProjects().find(p=>p.key===key);if(!p)return;if(($('title').value||subs.length)&&!confirm('Discard current form input? Saved drafts can be restored.'))return;writeDraft();reset();$('project').value=p.name;$('folder').value=p.folderId||'';$('pic').value=p.owner||'';focusInputSection('inputProjectSection','title')}});
$('projectsView').addEventListener('change',e=>{const box=e.target.closest('[data-project-milestone]');if(!box)return;const p=projectRecords.find(p=>projectKey(p.folderId,p.name)===box.dataset.projectKey),m=p?.milestones?.find(m=>m.id===box.dataset.projectMilestone);if(!m)return;m.done=box.checked;p.updated=stamp();localStorage.setItem('imxProjects',JSON.stringify(projectRecords));renderProjects();toast('Milestone updated')});
renderProjects();

function renderProjectStages(p,compact=false){const index=PROJECT_STAGES.indexOf(p.stage);return `<section class="stage-block ${compact?'stage-compact':''}" aria-label="Project milestone"><div class="stage-head"><strong>Milestone · ${esc(p.stage)}</strong><small>Stage ${index+1} of 4</small></div><div class="stage-track">${PROJECT_STAGES.map((stage,i)=>`<div class="stage-step ${i<index?'reached':''} ${i===index?'current':''} ${i===3?'stage-final':''}" ${i===index?'aria-current="step"':''}><span class="stage-number">${i<index||index===3&&i===3?'✓':i+1}</span><span>${stage}</span></div>`).join('')}</div>${compact?'':`<div class="stage-controls"><label for="detailProjectStage">Active stage</label><select id="detailProjectStage" data-project-stage="${esc(p.key)}">${PROJECT_STAGES.map(stage=>`<option ${stage===p.stage?'selected':''}>${stage}</option>`).join('')}</select></div><p class="stage-note">Select stage according to project status. Previous stages are marked achieved. Changing stage does not alter task status or checklists.</p>${p.stage==='Done'&&p.count>p.done?`<p class="stage-warning">Project stage is Done, but ${p.count-p.done} tasks are not yet completed.</p>`:''}`}</section>`}
function setProjectStage(key,stage){if(!PROJECT_STAGES.includes(stage))return;const project=collectProjects().find(p=>p.key===key);if(!project)return;const previous=project.stage;let record=projectRecords.find(p=>projectKey(p.folderId,p.name)===key);if(!record){record={id:uid(),name:project.name,folderId:project.folderId||'',milestones:project.milestones||[]};projectRecords.push(record)}record.stage=stage;record.updated=stamp();localStorage.setItem('imxProjects',JSON.stringify(projectRecords));renderProjects();offerUndo('Project milestone: '+stage,()=>{record.stage=previous;record.updated=stamp();localStorage.setItem('imxProjects',JSON.stringify(projectRecords));renderProjects()})}
$('projectsView').addEventListener('change',e=>{const select=e.target.closest('[data-project-stage]');if(select)setProjectStage(select.dataset.projectStage,select.value)});

function attachmentButton(taskId,nodeId,attachments){const list=Array.isArray(attachments)?attachments:[];return `<button type="button" class="attachment-button" data-attachments-task="${esc(taskId)}" ${nodeId?`data-attachments-node="${esc(nodeId)}"`:''}>▧ Attachments <span>${list.length}</span></button>${list.length?`<span class="attachment-summary">${list.filter(a=>a.kind==='file').length} file${list.filter(a=>a.kind==='file').length!==1?'s':''} · ${list.filter(a=>a.kind==='link').length} link${list.filter(a=>a.kind==='link').length!==1?'s':''}</span>`:''}`}
function findAttachmentNode(nodes,id){for(const n of nodes||[]){if(n.id===id)return n;const found=findAttachmentNode(n.children,id);if(found)return found}return null}
function mergeNodeAttachments(nodes,oldNodes){return nodes.map(n=>{const old=findAttachmentNode(oldNodes,n.id);return {...n,attachments:editorDocuments.get(n.id)??old?.attachments??n.attachments??[],children:mergeNodeAttachments(n.children||[],oldNodes)}})}
function purposeLabel(value){
 const code={'For Information':'IFI','For Review':'IFR','For Approval':'IFA','For Construction':'IFC'}[value];
 return code?code+' · '+value:value||'Unassigned';
}
function editorDocumentList(node){
 const key=node?.id??null;
 if(editorDocuments.has(key))return editorDocuments.get(key);
 const task=tasks.find(t=>t.id===$('id').value);
 return (node?findAttachmentNode(task?.subs,key)?.attachments??node.attachments:task?.attachments)??[];
}
function editorDocumentPanel(node){
 const list=editorDocumentList(node),key=jsArg(node?.id||'');
 return `<section class="editor-docs"><div class="editor-doc-head"><strong>Documents · ${node?'Detail':'Main task'} (${list.length})</strong><button type="button" onclick="openEditorDocuments(${key})">＋ Upload file / link</button></div>${list.map(a=>`<div class="editor-doc-row"><span>${esc(a.name)}</span><small>${esc(purposeLabel(a.purpose))}</small>${a.kind==='link'&&safeDocumentURL(a.url)?`<a target="_blank" rel="noopener noreferrer" href="${esc(safeDocumentURL(a.url))}">View</a><a target="_blank" rel="noopener noreferrer" download href="${esc(safeDocumentURL(a.downloadUrl)||safeDocumentURL(a.url))}">Download</a>`:`<button type="button" onclick="openEditorDocuments(${key});actOnAttachment('view',${jsArg(a.id)})">View</button><button type="button" onclick="openEditorDocuments(${key});actOnAttachment('download',${jsArg(a.id)})">Download</button>`}</div>`).join('')}</section>`;
}
function openEditorDocuments(nodeId){openAttachments(null,nodeId||null,true)}
function resolveAttachmentTarget(){
 if(attachmentTarget?.editor){
  const node=attachmentTarget.nodeId?findAttachmentNode(subs,attachmentTarget.nodeId):null;
  if(attachmentTarget.nodeId&&!node)return null;
  return {title:node?.title||$('title').value||'New Task',attachments:editorDocumentList(node)};
 }
 const task=tasks.find(t=>t.id===attachmentTarget?.taskId);return task?(attachmentTarget.nodeId?findAttachmentNode(task.subs,attachmentTarget.nodeId):task):null}
function openAttachments(taskId,nodeId=null,editor=false){if(attachmentBusy)return;attachmentTarget={taskId,nodeId,editor};const node=resolveAttachmentTarget();if(!node)return;$('attachmentContext').textContent=(nodeId?'Detail: ':'Task: ')+node.title;$('attachmentFiles').value='';$('attachmentLinkForm').reset();$('attachmentMessage').textContent='';$('attachmentPurpose').value='For Information';renderAttachments();$('attachmentDialog').showModal()}
function safeDocumentURL(value){try{const url=new URL(value);return ['https:','http:'].includes(url.protocol)?url.href:''}catch(e){return ''}}
function attachmentDB(){if(!attachmentDBPromise)attachmentDBPromise=new Promise((resolve,reject)=>{if(!window.indexedDB){reject(Error('File storage is not available in this browser. Use document links.'));return}const req=indexedDB.open('InfimechDocumentFiles',1);req.onupgradeneeded=()=>req.result.createObjectStore('files',{keyPath:'id'});req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)}).catch(e=>{attachmentDBPromise=null;throw e});return attachmentDBPromise}
async function fileDBAction(mode,action){const db=await attachmentDB();return new Promise((resolve,reject)=>{const tx=db.transaction('files',mode),req=action(tx.objectStore('files'));tx.oncomplete=()=>resolve(req?.result);tx.onerror=()=>reject(tx.error||Error('Failed to save file'));tx.onabort=()=>reject(tx.error||Error('File transaction aborted'))})}
async function getAttachmentFile(id){return fileDBAction('readonly',store=>store.get(id))}
function attachmentMessage(text,error=false){$('attachmentMessage').textContent=text;$('attachmentMessage').classList.toggle('attachment-status-error',error)}
function saveAttachmentMetadata(node,list){
 if(attachmentTarget?.editor){
  node.attachments=list;
  editorDocuments.set(attachmentTarget.nodeId,list);
  writeDraft();renderSubEdit();renderAttachments();return;
 }
 const previous=node.attachments;node.attachments=list;try{persist()}catch(e){node.attachments=previous;throw Error('Metadata not saved. Browser storage may be full.')}renderAttachments()}
function renderAttachments(){const node=resolveAttachmentTarget();if(!node)return;const list=node.attachments||[];$('attachmentList').innerHTML=list.length?list.map(a=>{const viewURL=safeDocumentURL(a.url),downloadURL=safeDocumentURL(a.downloadUrl)||viewURL;return `<article class="attachment-item"><div class="grow"><strong>${esc(a.name)}</strong><div class="attachment-info">${a.kind==='link'?'External link':formatFileSize(a.size)} · ${esc(a.createdAt||'')}</div><select aria-label="Issuance purpose for ${esc(a.name)}" data-attachment-purpose="${esc(a.id)}">${DOCUMENT_PURPOSES.map(v=>`<option value="${v}" ${v===a.purpose?'selected':''}>${purposeLabel(v)}</option>`).join('')}</select></div><div class="actions">${a.kind==='link'?`${viewURL?`<a href="${esc(viewURL)}" target="_blank" rel="noopener noreferrer">View ↗</a><a href="${esc(downloadURL)}" target="_blank" rel="noopener noreferrer" download="${esc(a.name)}" title="Download follows file provider permissions">Download ↗</a>`:'<span class="inline-error">Invalid link</span>'}`:`<button type="button" data-file-action="view" data-file-id="${esc(a.id)}">View</button><button type="button" data-file-action="download" data-file-id="${esc(a.id)}">Download</button>`}<button type="button" data-file-action="remove" data-file-id="${esc(a.id)}" aria-label="Delete attachment ${esc(a.name)}">Delete</button></div></article>`}).join(''):'<div class="empty">No attachments yet. Upload files or add document links.</div>'}
function formatFileSize(size=0){return size<1024?size+' B':size<1048576?(size/1024).toFixed(1)+' KB':(size/1048576).toFixed(1)+' MB'}
$('uploadAttachments').onclick=async()=>{const node=resolveAttachmentTarget(),files=[...$('attachmentFiles').files];if(!node||!files.length){attachmentMessage('Please select files first.',true);return}const button=$('uploadAttachments');button.disabled=true;attachmentBusy=true;const purpose=$('attachmentPurpose').value;$('attachmentDialog').querySelectorAll('input,select,button').forEach(e=>e.disabled=true);let saved=0;try{for(const file of files){attachmentMessage('Uploading '+file.name+'…');const id='doc-'+uid();const bytes=await readFileBytes(file);await fileDBAction('readwrite',store=>store.put({id,bytes,type:file.type,name:file.name}));const metadata={id,kind:'file',name:file.name,size:file.size,type:file.type,purpose,createdAt:stamp()};try{saveAttachmentMetadata(node,[...(node.attachments||[]),metadata])}catch(e){await fileDBAction('readwrite',store=>store.delete(id));throw e}saved++}$('attachmentFiles').value='';attachmentMessage(saved+' file(s) uploaded successfully.')}catch(e){attachmentMessage(saved+' file(s) saved. '+e.message,true)}finally{attachmentBusy=false;$('attachmentDialog').querySelectorAll('input,select,button').forEach(e=>e.disabled=false)}};
function readFileBytes(file){return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error('File cannot be read'));reader.readAsArrayBuffer(file)})}
$('attachmentLinkForm').onsubmit=e=>{e.preventDefault();const node=resolveAttachmentTarget(),name=$('attachmentLinkName').value.trim(),url=safeDocumentURL($('attachmentLinkUrl').value),downloadRaw=$('attachmentDownloadUrl').value.trim(),downloadUrl=safeDocumentURL(downloadRaw);if(!node)return;if(!name||!url||(downloadRaw&&!downloadUrl)){attachmentMessage('Please provide a name and valid HTTP/HTTPS link.',true);return}try{saveAttachmentMetadata(node,[...(node.attachments||[]),{id:'doc-'+uid(),kind:'link',name,url,downloadUrl,purpose:$('attachmentPurpose').value,createdAt:stamp()}]);$('attachmentLinkForm').reset();attachmentMessage('Link added successfully.')}catch(e){attachmentMessage(e.message,true)}};
function triggerDownload(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000)}
async function actOnAttachment(action,id){const node=resolveAttachmentTarget(),a=node?.attachments?.find(a=>a.id===id);if(!a)return;try{if(action==='remove'){if(!confirm('Delete attachment "'+a.name+'" from this task?'))return;saveAttachmentMetadata(node,node.attachments.filter(x=>x.id!==id));attachmentMessage('Attachment deleted.');return}const stored=await getAttachmentFile(id);if(!stored)throw Error('File not found in this browser. Import a backup that includes files or re-upload.');const blob=new Blob([stored.bytes],{type:stored.type||'application/octet-stream'});if(action==='download'){triggerDownload(blob,a.name);attachmentMessage('Download started.');return}const body=$('filePreviewBody');body.replaceChildren();$('filePreviewTitle').textContent=a.name;if(previewObjectURL)URL.revokeObjectURL(previewObjectURL);previewObjectURL=null;const type=stored.type||'';if(['image/png','image/jpeg','image/gif','image/webp','image/bmp','image/avif'].includes(type)){previewObjectURL=URL.createObjectURL(blob);const img=document.createElement('img');img.src=previewObjectURL;img.alt=a.name;body.appendChild(img)}else if(type==='application/pdf'){previewObjectURL=URL.createObjectURL(blob);const frame=document.createElement('iframe');frame.title=a.name;frame.src=previewObjectURL;body.appendChild(frame)}else if(type==='text/plain'||type==='text/csv'||type==='application/json'||/\.(txt|csv|log|json)$/i.test(a.name)){const pre=document.createElement('pre');pre.textContent=new TextDecoder().decode(stored.bytes.slice(0,1048576))+(stored.bytes.byteLength>1048576?'\n[Preview limited to 1 MB; download for full content.]':'');body.appendChild(pre)}else{const p=document.createElement('p');p.className='guidance';p.textContent='Preview not available for this format. Download to open with a suitable app.';body.appendChild(p)}const download=document.createElement('button');download.className='blue';download.textContent='Download file';download.onclick=()=>triggerDownload(blob,a.name);body.appendChild(download);$('filePreviewDialog').showModal()}catch(e){attachmentMessage(e.message,true)}}
document.addEventListener('click',e=>{const b=e.target.closest('[data-attachments-task]');if(b){openAttachments(b.dataset.attachmentsTask,b.dataset.attachmentsNode||null);if(b.dataset.registerFile&&$('attachmentDialog').open){const item=[...$('attachmentList').querySelectorAll('[data-attachment-purpose]')].find(el=>el.dataset.attachmentPurpose===b.dataset.registerFile)?.closest('.attachment-item');if(item){item.dataset.selected='true';item.scrollIntoView({block:'nearest'});item.querySelector('a,button,select')?.focus({preventScroll:true})}}}});
$('attachmentList').addEventListener('click',e=>{const b=e.target.closest('[data-file-action]');if(b)actOnAttachment(b.dataset.fileAction,b.dataset.fileId)});
$('attachmentList').addEventListener('change',e=>{const select=e.target.closest('[data-attachment-purpose]');if(!select)return;const node=resolveAttachmentTarget();try{saveAttachmentMetadata(node,(node.attachments||[]).map(a=>a.id===select.dataset.attachmentPurpose?{...a,purpose:select.value}:a));attachmentMessage('Issuance purpose updated.')}catch(e){attachmentMessage(e.message,true)}});
$('filePreviewDialog').addEventListener('close',()=>{if(previewObjectURL)URL.revokeObjectURL(previewObjectURL);previewObjectURL=null;$('filePreviewBody').replaceChildren()});
function allAttachmentMetadata(source=tasks){const result=[];function walk(node){result.push(...(node.attachments||[]));(node.subs||node.children||[]).forEach(walk)}source.forEach(walk);return result}
function bufferToBase64(bytes){let binary='';const arr=new Uint8Array(bytes);for(let i=0;i<arr.length;i+=32768)binary+=String.fromCharCode(...arr.subarray(i,i+32768));return btoa(binary)}
async function buildFullBackup(){const refs=[...new Map(allAttachmentMetadata().filter(a=>a.kind==='file').map(a=>[a.id,a])).values()],fileData=[];for(const a of refs){const stored=await getAttachmentFile(a.id);if(!stored)throw Error('File "'+a.name+'" is not available. Re-upload or remove reference before full backup export.');fileData.push({id:stored.id,name:stored.name,type:stored.type,base64:bufferToBase64(stored.bytes)})}return {format:'infimech-task-tracker',version:4,exportedAt:new Date().toISOString(),tasks,folders,notes,projects:projectRecords,fileData}}
async function restoreAttachmentBackup(data){if(!Array.isArray(data.fileData)||!data.fileData.length)return;const allowed=new Set(allAttachmentMetadata(data.tasks||[]).filter(a=>a.kind==='file').map(a=>a.id));const records=data.fileData.map(f=>{if(typeof f.id!=='string'||typeof f.base64!=='string'||!allowed.has(f.id))throw Error('Backup attachment data is invalid.');const binary=atob(f.base64),bytes=new Uint8Array(binary.length);for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);return {id:f.id,name:String(f.name||'file'),type:String(f.type||''),bytes:bytes.buffer}});await fileDBAction('readwrite',store=>{for(const record of records)store.put(record)})}
$('export').onclick=async()=>{const button=$('export');if(attachmentBusy){toast('Please wait for file uploads to finish before exporting backup.');return}button.disabled=true;button.textContent='Preparing files…';try{const backup=await buildFullBackup();triggerDownload(new Blob([JSON.stringify(backup)],{type:'application/json'}),'infimech-full-backup.json');toast('Complete backup with files is ready for download')}catch(e){alert('Export failed: '+e.message)}finally{button.disabled=false;button.textContent='Export backup + files'}};
$('export').textContent='Export backup + files';

function ganttNodeKey(taskId,nodeId=null){return JSON.stringify([taskId,nodeId])}
function ganttRows(all=false){const selected=all?'all':$('ganttProject').value;const rows=[];function walk(task,node,depth,parentKey,wbs){const key=ganttNodeKey(task.id,node===task?null:node.id),children=node===task?(task.subs||[]):(node.children||[]);const row={key,parentKey,depth,wbs,folderId:task.folderId,project:task.project,taskId:task.id,node,title:node.title||'Unnamed',childKeys:[],start:dateNumber(node.start),finish:dateNumber(node.due),pct:node===task?taskPct(task):node.done?100:node.children?.length?Math.round(countDoneNodes(node.children)/countNodes(node.children)*100):0};rows.push(row);children.forEach((child,i)=>{row.childKeys.push(ganttNodeKey(task.id,child.id));walk(task,child,depth+1,key,wbs+'.'+(i+1))})}tasks.filter(t=>selected==='all'||projectKey(t.folderId,t.project)===selected).forEach((t,i)=>walk(t,t,0,null,String(i+1)));const map=new Map(rows.map(r=>[r.key,r]));[...rows].reverse().forEach(r=>{const childRows=r.childKeys.map(k=>map.get(k));const starts=[r.start,...childRows.map(c=>c.rangeStart)].filter(Number.isFinite),finishes=[r.finish,...childRows.map(c=>c.rangeFinish)].filter(Number.isFinite);r.rangeStart=starts.length?Math.min(...starts):null;r.rangeFinish=finishes.length?Math.max(...finishes):null});return rows}
function countDoneNodes(nodes){return (nodes||[]).reduce((n,x)=>n+(x.done?1:0)+countDoneNodes(x.children),0)}
function dateNumber(date){if(!/^\d{4}-\d{2}-\d{2}$/.test(date||''))return null;if(Number(date.slice(0,4))<1900||Number(date.slice(0,4))>2200)return null;const n=Date.parse(date+'T00:00:00Z');return Number.isFinite(n)&&new Date(n).toISOString().slice(0,10)===date?Math.floor(n/86400000):null}
function ganttDate(day){return new Date(day*86400000).toLocaleDateString('en-US',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'})}
function ganttAttr(key){return `data-gantt-edit="${esc(key)}"`}
function renderGantt(){const selection=$('ganttProject').value||'all';const projects=collectProjects();$('ganttProject').innerHTML='<option value="all">All projects / tasks</option>'+projects.map(p=>`<option value="${esc(p.key)}">${esc(p.name)} · ${esc(folders.find(f=>String(f.id)===String(p.folderId))?.name||'No folder')}</option>`).join('');$('ganttProject').value=[...$('ganttProject').options].some(o=>o.value===selection)?selection:'all';const displayedProjects=projects.filter(p=>$('ganttProject').value==='all'||p.key===$('ganttProject').value);
 const activities=ganttRows();
 const rows=displayedProjects.flatMap(p=>[{
  isProject:true,key:'project:'+p.key,projectKey:p.key,parentKey:null,depth:0,wbs:'',title:p.name,
  rangeStart:dateNumber(p.start),rangeFinish:dateNumber(p.deadline),start:dateNumber(p.start),finish:dateNumber(p.deadline),
  childKeys:[],pct:p.pct,node:{},derived:!p.due
 },...activities.filter(r=>projectKey(r.folderId,r.project)===p.key)]);
 rows.push(...activities.filter(r=>!String(r.project||'').trim()));
 const map=new Map(rows.map(r=>[r.key,r])),visible=rows.filter(r=>{let parent=r.parentKey;while(parent){if(ganttCollapsed.has(parent))return false;parent=map.get(parent)?.parentKey}return true});const today=dateNumber(localDate()),points=rows.flatMap(r=>[r.rangeStart,r.rangeFinish]).filter(Number.isFinite);const first=(points.length?Math.min(...points):today)-4,last=(points.length?Math.max(...points):today+30)+5;const scale=$('ganttScale').value,px=Math.min(scale==='day'?34:scale==='week'?13:4,24000/(last-first+1));const days=last-first+1,width=Math.max(740,days*px),step=Math.max(scale==='day'?1:scale==='week'?7:30,Math.ceil(65/px)),height=64+visible.length*44;const x=day=>(day-first)*px;const left=visible.map(r=>`<div class="gantt-name-row ${r.isProject?'gantt-project-row':''}" style="padding-left:${Math.min(r.depth,10)*14+6}px">${r.childKeys.length?`<button type="button" class="gantt-toggle" data-gantt-toggle="${esc(r.key)}" aria-expanded="${!ganttCollapsed.has(r.key)}" aria-label="Expand or collapse ${esc(r.title)}">${ganttCollapsed.has(r.key)?'▶':'▼'}</button>`:'<span style="width:24px;flex:none"></span>'}<button type="button" class="gantt-name-button ${r.childKeys.length?'parent':''}" ${ganttAttr(r.key)} title="${esc(r.title)}">${r.isProject?'Project ·':r.wbs} ${esc(r.title)}</button><span class="gantt-duration">${Number.isFinite(r.rangeStart)&&Number.isFinite(r.rangeFinish)?Math.max(0,r.rangeFinish-r.rangeStart+1)+' days':'—'}</span></div>`).join('');let svg=`<svg class="gantt-chart" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="Project timeline"><defs><marker id="ganttArrow" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0 0L6 3L0 6Z" fill="#7c8da3"/></marker></defs><rect width="${width}" height="64" fill="#f7faff"/>`;for(let d=first;d<=last;d+=step){const date=new Date(d*86400000);svg+=`<line x1="${x(d)}" y1="32" x2="${x(d)}" y2="${height}" stroke="#edf1f6"/><text x="${x(d)+5}" y="49" font-size="10" fill="#71839c">${esc(date.toLocaleDateString('en-US',{day:'numeric',month:scale==='month'?'short':undefined,timeZone:'UTC'}))}</text>`}let previousMonth='',lastMonthX=-1000;for(let d=first;d<=last;d++){const date=new Date(d*86400000),month=date.toLocaleDateString('en-US',{month:'long',year:'numeric',timeZone:'UTC'});if(month!==previousMonth&&x(d)-lastMonthX>=115){lastMonthX=x(d);svg+=`<text x="${x(d)+5}" y="20" font-size="11" fill="#486889">${esc(month)}</text>`;previousMonth=month}}visible.forEach((r,i)=>{const y=64+i*44;svg+=`<line x1="0" y1="${y+44}" x2="${width}" y2="${y+44}" stroke="#eff2f7"/>`;if(Number.isFinite(r.rangeStart)&&Number.isFinite(r.rangeFinish)&&r.rangeStart<=r.rangeFinish){const bx=x(r.rangeStart),bw=Math.max(px,(r.rangeFinish-r.rangeStart+1)*px),bh=r.childKeys.length?10:18;svg+=`<g class="gantt-bar" tabindex="0" role="button" ${ganttAttr(r.key)} aria-label="Configure ${esc(r.title)}, ${ganttDate(r.rangeStart)} to ${ganttDate(r.rangeFinish)}"><title>${esc(r.title)} · ${ganttDate(r.rangeStart)} – ${ganttDate(r.rangeFinish)} · ${r.pct}%</title><rect x="${bx}" y="${y+14}" width="${bw}" height="${bh}" rx="3" fill="${r.childKeys.length?'#8798ae':'#3487ec'}"/><rect x="${bx}" y="${y+14}" width="${bw*r.pct/100}" height="${bh}" rx="3" fill="${r.childKeys.length?'#5e728e':'#1b52a4'}"/></g>`}
  if(Number.isFinite(r.rangeFinish)&&(r.isProject||r.rangeStart===null)){
  const mx=x(r.rangeFinish)+px/2,my=y+23;
  svg+=`<g class="gantt-bar" tabindex="0" role="button" ${ganttAttr(r.key)} aria-label="Deadline ${esc(r.title)} ${ganttDate(r.rangeFinish)}"><title>${r.derived?'Target from task schedule':'Deadline'} · ${ganttDate(r.rangeFinish)}</title><path d="M${mx} ${my-8}l8 8 -8 8 -8 -8Z" fill="#173e81" stroke="white"/></g>`;
  }else if(Number.isFinite(r.rangeStart)&&r.rangeFinish===null){
  const cx=x(r.rangeStart)+px/2;
  svg+=`<g class="gantt-bar" role="button" tabindex="0" ${ganttAttr(r.key)} aria-label="Start ${esc(r.title)} · ${ganttDate(r.rangeStart)}"><title>Start · ${ganttDate(r.rangeStart)}</title><circle cx="${cx}" cy="${y+23}" r="6" fill="#2563eb"/></g>`;
  }else if(!(Number.isFinite(r.rangeStart)&&Number.isFinite(r.rangeFinish)&&r.rangeStart<=r.rangeFinish))svg+=`<text x="12" y="${y+27}" font-size="11" fill="#9aa7b9">${r.start!==null||r.finish!==null?'Set start & finish dates':'Not scheduled'}</text>`});const warnings=[];rows.forEach(r=>{if(r.start!==null&&r.finish!==null&&r.start>r.finish)warnings.push(r.title+': finish date is before start date.');(r.node.predecessors||[]).forEach(key=>{const pred=map.get(key);if(!pred){warnings.push(r.title+': predecessor is outside current view or deleted.');return}if(Number.isFinite(pred.rangeFinish)&&Number.isFinite(r.rangeStart)&&r.rangeStart<=pred.rangeFinish)warnings.push(r.title+': starts before predecessor '+pred.title+' finishes (Finish-to-Start).');const i=visible.indexOf(r),j=visible.indexOf(pred);if(i<0||j<0||!Number.isFinite(r.rangeStart)||!Number.isFinite(pred.rangeFinish))return;const sx=x(pred.rangeFinish+1),sy=64+j*44+23,tx=x(r.rangeStart),ty=64+i*44+23,bend=Math.max(sx+10,tx-12);svg+=`<path d="M${sx} ${sy}H${bend}V${ty}H${tx}" fill="none" stroke="#7c8da3" stroke-width="1.2" marker-end="url(#ganttArrow)" pointer-events="none"/>`})});if(today>=first&&today<=last)svg+=`<line x1="${x(today)}" y1="0" x2="${x(today)}" y2="${height}" stroke="#c16aaa" stroke-width="1.5" stroke-dasharray="5 4"/><text x="${x(today)+4}" y="61" fill="#a34d8b" font-size="9">Today</text>`;svg+='</svg>';$('ganttCanvas').innerHTML=rows.length?`<div class="gantt-grid"><div class="gantt-left"><div class="gantt-table-head"><span>Task Name / WBS</span><span>Days</span></div>${left}</div><div>${svg}</div></div>`:'<div class="empty">No tasks for this project yet. Add tasks via Project Tracking.</div>';$('ganttSummary').textContent=points.length?`Schedule range: ${ganttDate(first+4)} – ${ganttDate(last-5)} · ${last-first-8} calendar days · ${displayedProjects.length} projects · ${activities.length} activities`:'Incomplete schedule. Click a task name to enter start and finish dates.';$('ganttWarnings').innerHTML=warnings.map(w=>`<div class="gantt-warning-item">${esc(w)}</div>`).join('');$('ganttViewport').dataset.todayX=String(x(today));$('ganttViewport').dataset.todayInRange=String(today>=first&&today<=last)}
function ganttToday(){if($('ganttViewport').dataset.todayInRange!=='true'){toast('Today is outside the project schedule range.');return}$('ganttViewport').scrollLeft=Math.max(0,Number($('ganttViewport').dataset.todayX)-120)}
function ganttRelated(a,b,rows){const map=new Map(rows.map(r=>[r.key,r]));function ancestor(key,target){let p=map.get(key)?.parentKey;while(p){if(p===target)return true;p=map.get(p)?.parentKey}return false}return a===b||ancestor(a,b)||ancestor(b,a)}
function openGanttEditor(key){if(key.startsWith('project:')){openProjectEditor(key.slice(8));return}const rows=ganttRows(),row=rows.find(r=>r.key===key);if(!row)return;ganttEditingKey=key;$('ganttDialogContext').textContent=row.wbs+' · '+row.title;$('ganttStart').value=row.node.start||'';$('ganttFinish').value=row.node.due||'';$('ganttError').textContent='';const candidates=rows.filter(r=>!ganttRelated(key,r.key,rows));$('ganttPredecessors').innerHTML=candidates.length?candidates.map(r=>`<label><input type="checkbox" value="${esc(r.key)}" ${(row.node.predecessors||[]).includes(r.key)?'checked':''}>${r.wbs} ${esc(r.title)}</label>`).join(''):'<span class="helper">No other activities available to be predecessors.</span>';$('ganttDialog').showModal()}
function ganttHasCycle(rows,editedKey,predecessors){const map=new Map(rows.map(r=>[r.key,r])),visiting=new Set(),visited=new Set();function visit(key){if(visiting.has(key))return true;if(visited.has(key)||!map.has(key))return false;visiting.add(key);const deps=key===editedKey?predecessors:map.get(key).node.predecessors||[];if(deps.some(visit))return true;visiting.delete(key);visited.add(key);return false}return rows.some(r=>visit(r.key))}
$('ganttForm').onsubmit=e=>{e.preventDefault();const rows=ganttRows(),row=rows.find(r=>r.key===ganttEditingKey);if(!row)return;const start=$('ganttStart').value,finish=$('ganttFinish').value,visibleDeps=[...$('ganttPredecessors').querySelectorAll('input:checked')].map(i=>i.value),deps=[...new Set([...visibleDeps,...(row.node.predecessors||[]).filter(key=>!rows.some(r=>r.key===key))])];if([start,finish].some(d=>d&&dateNumber(d)===null)){$('ganttError').textContent='Please use valid dates between 1900 and 2200.';return}if(start&&finish&&start>finish){$('ganttError').textContent='Finish date cannot be before start date.';return}if(ganttHasCycle(ganttRows(true),row.key,deps)){$('ganttError').textContent='This relationship creates a circular dependency. Please select another predecessor.';return}row.node.start=start;row.node.due=finish;row.node.predecessors=deps;const task=tasks.find(t=>t.id===row.taskId);task.updated=stamp();if($('id').value===task.id){
 if(row.node===task){$('taskStart').value=start;$('due').value=finish}
 else{const draftNode=findAttachmentNode(subs,row.node.id);if(draftNode){Object.assign(draftNode,{start,due:finish,predecessors:deps});renderSubEdit()}}
 scheduleDraft();
 }persist();$('ganttDialog').close();renderGantt();toast('Schedule and dependencies saved')};
$('ganttProject').onchange=()=>{ganttCollapsed.clear();renderGantt()};$('ganttScale').onchange=renderGantt;
$('ganttCanvas').addEventListener('click',e=>{const edit=e.target.closest('[data-gantt-edit]'),toggle=e.target.closest('[data-gantt-toggle]');if(edit)openGanttEditor(edit.dataset.ganttEdit);if(toggle){const key=toggle.dataset.ganttToggle;ganttCollapsed.has(key)?ganttCollapsed.delete(key):ganttCollapsed.add(key);renderGantt()}});
$('ganttCanvas').addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target.matches('g[data-gantt-edit]')){e.preventDefault();openGanttEditor(e.target.dataset.ganttEdit)}});

function jsArg(value){return esc(JSON.stringify(String(value)))}
function validateWorkspaceImport(data){const list=Array.isArray(data)?data:data?.tasks;if(!Array.isArray(list))throw Error('Backup must contain a list of tasks.');const ids=new Set();function validateNode(n,depth=0){if(!n||typeof n!=='object'||Array.isArray(n)||typeof n.title!=='string')throw Error('Task/detail name in backup is invalid.');if(depth>20)throw Error('Backup hierarchy exceeds 20 levels.');if(n.id!=null&&typeof n.id!=='string')throw Error('Task/detail ID must be a string.');if(n.id){if(ids.has(n.id))throw Error('Duplicate task/detail ID in backup.');ids.add(n.id)}for(const key of ['project','pic','note','folderId','detail','start','due'])if(n[key]!=null&&typeof n[key]!=='string')throw Error('Column '+key+' in backup must be text.');if(n.status!=null&&!['Open','In Progress','Review','Done'].includes(n.status))throw Error('Unrecognized task status.');if(n.predecessors!=null&&(!Array.isArray(n.predecessors)||n.predecessors.some(x=>typeof x!=='string')))throw Error('Invalid backup dependencies.');if(n.attachments!=null&&(!Array.isArray(n.attachments)||n.attachments.some(a=>!a||typeof a.id!=='string'||typeof a.name!=='string'||!['file','link'].includes(a.kind))))throw Error('Invalid backup attachments.');for(const key of ['subs','children']){if(n[key]!=null&&!Array.isArray(n[key]))throw Error('Invalid backup hierarchy.');(n[key]||[]).forEach(c=>validateNode(c,depth+1))}}list.forEach(t=>validateNode(t));if(!Array.isArray(data)){for(const key of ['folders','notes','projects']){if(data[key]!=null&&!Array.isArray(data[key]))throw Error(key+' must be an array.');(data[key]||[]).forEach(item=>{if(!item||typeof item!=='object'||typeof item[key==='notes'?'title':'name']!=='string')throw Error('Data '+key+' is invalid.')})}}}
document.addEventListener('toggle',e=>{const detail=e.target;if(detail.matches?.('[data-task-details]')&&detail.isConnected){if(detail.open)openTaskDetails.add(detail.dataset.taskDetails);else openTaskDetails.delete(detail.dataset.taskDetails)}},true);
document.addEventListener('click',e=>{document.querySelectorAll('.data-menu[open]').forEach(menu=>{if(!menu.contains(e.target))menu.open=false})});
$('attachmentDialog').addEventListener('cancel',e=>{if(attachmentBusy)e.preventDefault()});
// Capture open details before rerender so checkbox changes do not collapse the current branch.
const baseRender=render;
render=function(){document.querySelectorAll('.view.active [data-task-details]').forEach(el=>{if(el.open)openTaskDetails.add(el.dataset.taskDetails);else openTaskDetails.delete(el.dataset.taskDetails)});baseRender()};
// Keep the small-screen active tab within reach.
const baseShowView=showView;
showView=function(id){baseShowView(id);document.querySelector(`.navbtn[data-view="${id}"]`)?.scrollIntoView({block:'nearest',inline:'nearest',behavior:'smooth'})};



// ==========================================
// MICROSERVICE API INTEGRATION & EXPORTS
// ==========================================

const API_BASE = (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.VITE_API_BASE) || '/api';
let currentUser = null;
let authToken = localStorage.getItem('imx_token') || null;

function getAuthHeader() {
  return authToken ? { 'Authorization': 'Bearer ' + authToken } : {};
}

async function apiRequest(endpoint, method = 'GET', body = null) {
  const headers = { ...getAuthHeader() };
  const options = { method, headers };
  if (body) {
    if (body instanceof FormData) {
      options.body = body;
    } else {
      headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify(body);
    }
  }

  const res = await fetch(API_BASE + endpoint, options);
  if (res.status === 401 || res.status === 403) {
    handleUnauthorized();
    throw new Error('Login session expired.');
  }
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(json?.message || json?.error || 'Request failed (' + res.status + ')');
  }
  return json;
}

function handleUnauthorized() {
  authToken = null;
  currentUser = null;
  localStorage.removeItem('imx_token');
  localStorage.removeItem('imx_user');
  updateUserUI();
  showLoginView(true);
}

function showLoginView(show) {
  const dlg = document.getElementById('loginDialog');
  const loginTrigger = document.getElementById('loginBtnTrigger');
  const logoutTrigger = document.getElementById('logoutBtn');

  if (show) {
    if (dlg && typeof dlg.showModal === 'function') {
      try {
        if (!dlg.open) dlg.showModal();
      } catch (e) {}
    }
    if (loginTrigger) loginTrigger.style.display = 'block';
    if (logoutTrigger) logoutTrigger.style.display = 'none';
  } else {
    if (dlg && typeof dlg.close === 'function') {
      try {
        if (dlg.open) dlg.close();
      } catch (e) {}
    }
    if (loginTrigger) loginTrigger.style.display = 'none';
    if (logoutTrigger) logoutTrigger.style.display = 'block';
  }
}

// ------------------------------------------
// Live Data Sync with Database
// ------------------------------------------
let liveSyncInProgress = false;

async function syncAllDataFromAPI() {
  if (liveSyncInProgress || !authToken) return;
  liveSyncInProgress = true;
  const statusEl = document.getElementById('sideDbStatus');
  if (statusEl) statusEl.textContent = 'Syncing data...';

  try {
    const [fetchedTasks, fetchedFolders, fetchedProjects, fetchedNotes, fetchedDocs, fetchedUsers] = await Promise.all([
      apiRequest('/workspace/tasks'),
      apiRequest('/workspace/folders'),
      apiRequest('/workspace/projects'),
      apiRequest('/workspace/notes'),
      apiRequest('/workspace/documents'),
      apiRequest('/workspace/users')
    ]);

    if (Array.isArray(fetchedTasks)) {
      tasks = fetchedTasks.map(t => ({
        ...t,
        id: String(t.id),
        folderId: t.folderId ? String(t.folderId) : '',
        subs: Array.isArray(t.subs) ? t.subs.map(s => normalizeNode(s)) : []
      }));
    }
    if (Array.isArray(fetchedFolders)) {
      folders = fetchedFolders.map(f => ({ ...f, id: String(f.id) }));
    }
    if (Array.isArray(fetchedProjects)) {
      projectRecords = fetchedProjects.map(p => ({
        id: p.id,
        key: JSON.stringify([p.folder_id ? String(p.folder_id) : '', String(p.name).trim()]),
        name: p.name,
        folderId: p.folder_id ? String(p.folder_id) : '',
        client: p.client || '',
        owner: p.pic || '',
        priority: p.priority || 'Medium',
        stage: p.stage || 'Preparation',
        start: p.start_date || '',
        due: p.due_date || '',
        description: p.description || '',
        milestones: Array.isArray(p.milestones) ? p.milestones : []
      }));
    }
    if (Array.isArray(fetchedNotes)) {
      notes = fetchedNotes.map(n => ({ ...n, id: String(n.id) }));
    }

    // Cache locally
    localStorage.setItem('imxSimpleTasks', JSON.stringify(tasks));
    localStorage.setItem('imxTaskFolders', JSON.stringify(folders));
    localStorage.setItem('imxProjects', JSON.stringify(projectRecords));
    localStorage.setItem('imxSimpleNotes', JSON.stringify(notes));

    refreshFolderSelect();
    refreshNoteFolderSelect();

    if (statusEl) statusEl.textContent = 'Connected to ERP Database';
    render();
  } catch (err) {
    console.error('Sync error:', err);
    if (statusEl) statusEl.textContent = 'Failed to sync database';
  } finally {
    liveSyncInProgress = false;
  }
}

// ------------------------------------------
// Unified Task Form Submit (Create & Edit)
// ------------------------------------------
$('form').onsubmit = async function(e) {
  e.preventDefault();
  const titleVal = $('title').value.trim();
  if (!titleVal) {
    formError('Task name is required.');
    $('title').focus();
    return;
  }
  if (hasBlankNode(subs)) {
    formError('Please provide a name for each detail or remove unused rows.');
    return;
  }
  const scheduleError = invalidSchedule({
    title: titleVal,
    start: $('taskStart').value,
    due: $('due').value,
    children: subs
  });
  if (scheduleError) {
    formError(scheduleError);
    return;
  }
  $('formError').classList.add('hidden');

  const id = $('id').value;
  const isEdit = !!(id && tasks.some(t => String(t.id) === String(id)));

  const now = stamp();
  const old = isEdit ? tasks.find(t => String(t.id) === String(id)) : null;

  const localTask = {
    ...(old || {}),
    id: id || uid(),
    title: titleVal,
    project: $('project').value.trim() || 'General',
    folderId: $('folder').value || '',
    pic: $('pic').value.trim(),
    start: $('taskStart').value || '',
    due: $('due').value || '',
    gantt_start: $('taskStart').value || '',
    gantt_finish: $('due').value || '',
    status: $('status').value || 'Open',
    note: $('note').value.trim(),
    updated: now,
    attachments: editorDocuments.get(null) ?? old?.attachments ?? [],
    levelNames: levelNames.slice(),
    subs: mergeNodeAttachments(subs, old?.subs || []).map(s => normalizeNode(s))
  };

  if (isEdit) {
    tasks = tasks.map(x => String(x.id) === String(id) ? localTask : x);
  } else {
    tasks.unshift(localTask);
  }

  persist();
  discardDraft();
  reset();
  clearTaskFilters();
  showView('progressView');
  expandAllProgress();
  render();
  toast(isEdit ? 'Task updated successfully' : 'Task saved successfully');

  if (authToken) {
    try {
      const payload = {
        title: localTask.title,
        project: localTask.project,
        folderId: localTask.folderId || null,
        pic: localTask.pic,
        due: localTask.due || null,
        gantt_start: localTask.start || null,
        gantt_finish: localTask.due || null,
        status: localTask.status,
        note: localTask.note,
        subs: localTask.subs || []
      };

      if (isEdit) {
        await apiRequest('/workspace/tasks/' + id, 'PUT', payload);
      } else {
        const res = await apiRequest('/workspace/tasks', 'POST', payload);
        if (res && res.id) {
          localTask.id = String(res.id);
          persist();
        }
      }
      await syncAllDataFromAPI();
    } catch (apiErr) {
      console.warn('API sync warning:', apiErr.message);
    }
  }
};

// Unified Task Delete
$('delete').onclick = async function() {
  const id = $('id').value;
  if (!id) return;
  if (!confirm('Delete task and all its work details?')) return;

  tasks = tasks.filter(x => String(x.id) !== String(id));
  persist();
  discardDraft();
  reset();
  showView('progressView');
  render();
  toast('Task deleted successfully');

  if (authToken) {
    try {
      await apiRequest('/workspace/tasks/' + id, 'DELETE');
      await syncAllDataFromAPI();
    } catch (err) {
      console.warn('Delete on API warning:', err.message);
    }
  }
};

// Task Toggle Override
const origToggleTask = toggleTask;
toggleTask = async function(id, done) {
  origToggleTask(id, done);
  if (authToken) {
    try {
      await apiRequest('/workspace/tasks/' + id + '/toggle', 'PUT');
    } catch (err) {}
  }
};

// Subtask Toggle Override
const origToggleTreeNode = toggleTreeNode;
toggleTreeNode = async function(tid, path, done) {
  const node = findNodeByPath(tid, path);
  origToggleTreeNode(tid, path, done);
  if (node && node.id && authToken) {
    try {
      await apiRequest('/workspace/subtasks/' + node.id + '/toggle', 'PUT');
    } catch (err) {}
  }
};

// Folder Form Submit Override
$('folderForm').onsubmit = async function(e) {
  e.preventDefault();
  const name = $('folderName').value.trim();
  const description = $('folderDescription').value.trim();
  const folderId = $('folderId').value;
  if (!name) return;

  try {
    if (folderId) {
      await apiRequest('/workspace/folders/' + folderId, 'PUT', { name, description });
      toast('Folder updated successfully');
    } else {
      await apiRequest('/workspace/folders', 'POST', { name, description });
      toast('Folder created successfully');
    }
    resetFolderForm();
    await syncAllDataFromAPI();
  } catch (err) {
    alert('Failed to save folder: ' + err.message);
  }
};

const origDeleteFolder = deleteFolder;
deleteFolder = async function(id) {
  const f = folders.find(x => String(x.id) === String(id));
  if (!f || !confirm('Delete folder "' + f.name + '"?')) return;
  try {
    await apiRequest('/workspace/folders/' + id, 'DELETE');
    toast('Folder deleted successfully');
    await syncAllDataFromAPI();
  } catch (err) {
    alert('Failed to delete folder: ' + err.message);
  }
};

// Notes Form Submit Override
if ($('inputNoteForm')) {
  $('inputNoteForm').onsubmit = async function(e) {
    e.preventDefault();
    const title = $('inputNoteTitle').value.trim();
    const body = $('inputNoteBody').value || '';
    const folderId = $('inputNoteFolder').value || null;
    const project = $('inputNoteProject').value || 'General';
    const editingId = $('inputNoteId')?.value;
    if (!title) return;

    try {
      if (editingId) {
        await apiRequest('/workspace/notes/' + editingId, 'PUT', { title, body, folderId, project });
        toast('Note updated successfully');
      } else {
        await apiRequest('/workspace/notes', 'POST', { title, body, folderId, project });
        toast('Note created successfully');
      }
      resetInputNoteForm();
      showView('notesView');
      await syncAllDataFromAPI();
    } catch (err) {
      alert('Failed to save note: ' + err.message);
    }
  };
}

const origDeleteNote = deleteNote;
deleteNote = async function(id) {
  const n = notes.find(x => String(x.id) === String(id));
  if (!n || !confirm('Delete note "' + n.title + '"?')) return;
  try {
    await apiRequest('/workspace/notes/' + id, 'DELETE');
    toast('Note deleted successfully');
    await syncAllDataFromAPI();
  } catch (err) {
    alert('Failed to delete note: ' + err.message);
  }
};

// Project Editor Submit Override
if ($('projectForm')) {
  $('projectForm').onsubmit = async function(e) {
    e.preventDefault();
    const key = $('projectEditKey').value;
    const name = $('projectName').value.trim();
    const folderId = $('projectFolder').value || null;
    const client = $('projectClient').value.trim();
    const owner = $('projectOwner').value.trim();
    const priority = $('projectPriority').value;
    const start = $('projectStart').value || null;
    const due = $('projectDue').value || null;
    const description = $('projectDescription').value;
    const stage = $('projectStage').value;

    const milestones = ($('projectMilestones')?.value || '')
      .split('\n')
      .map(input => input.trim())
      .filter(Boolean);

    try {
      const existing = projectRecords.find(p => p.key === key);
      if (existing && existing.id) {
        await apiRequest('/workspace/projects/' + existing.id, 'PUT', {
          name, folder_id: folderId, client, priority, start_date: start, due_date: due, description, stage, milestones
        });
      } else {
        await apiRequest('/workspace/projects', 'POST', {
          name, folder_id: folderId, client, priority, start_date: start, due_date: due, description, stage, milestones
        });
      }
      $('projectDialog').close();
      toast('Project saved successfully');
      await syncAllDataFromAPI();
    } catch (err) {
      $('projectFormError').textContent = err.message;
      $('projectFormError').classList.remove('hidden');
    }
  };
}

// Gantt Form Submit Override
if ($('ganttForm')) {
  $('ganttForm').onsubmit = async function(e) {
    e.preventDefault();
    if (!ganttEditingKey) return;
    const start = $('ganttStart').value || null;
    const finish = $('ganttFinish').value || null;
    const visibleDeps = [...$('ganttPredecessors').querySelectorAll('input:checked')].map(i => i.value);
    const predecessors = visibleDeps.join(',');

    const t = tasks.find(x => String(x.id) === String(ganttEditingKey));
    if (t) {
      t.gantt_start = start;
      t.gantt_finish = finish;
      t.predecessors = predecessors;
      try {
        await apiRequest('/workspace/tasks/' + t.id, 'PUT', { gantt_start: start, gantt_finish: finish, predecessors });
        $('ganttDialog').close();
        toast('Gantt schedule saved');
        renderGantt();
      } catch (err) {
        $('ganttError').textContent = err.message;
        $('ganttError').classList.remove('hidden');
      }
    }
  };
}

// ------------------------------------------
// Login Form Handler
// ------------------------------------------
const loginFormEl = document.getElementById('loginForm');
if (loginFormEl) {
  loginFormEl.addEventListener('submit', async function(e) {
    e.preventDefault();
    const username = $('loginUsername').value.trim();
    const password = $('loginPassword').value;
    const errorEl = $('loginError');
    const submitBtn = $('loginSubmitBtn');

    errorEl.classList.add('hidden');
    submitBtn.disabled = true;
    submitBtn.textContent = 'Verifying...';

    try {
      const data = await apiRequest('/auth/login', 'POST', { username, password });
      authToken = data.token;
      currentUser = data.user;
      localStorage.setItem('imx_token', authToken);
      localStorage.setItem('imx_user', JSON.stringify(currentUser));

      updateUserUI();
      showLoginView(false);
      await syncAllDataFromAPI();
      toast('Welcome, ' + (currentUser.name || currentUser.username) + '!');
    } catch (err) {
      errorEl.textContent = err.message;
      errorEl.classList.remove('hidden');
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Sign in to Workspace';
    }
  });
}

function updateUserUI() {
  const nameEl = document.getElementById('sideUserName');
  const roleEl = document.getElementById('sideUserRole');
  const topAvatar = document.querySelector('.avatar');

  if (currentUser) {
    if (nameEl) nameEl.textContent = currentUser.name || currentUser.username;
    if (roleEl) roleEl.textContent = currentUser.role || 'User';
    if (topAvatar) {
      const initials = (currentUser.name || currentUser.username || 'IM').slice(0, 2).toUpperCase();
      topAvatar.textContent = initials;
      topAvatar.title = currentUser.name || currentUser.username;
    }
  } else {
    if (nameEl) nameEl.textContent = 'Guest';
    if (roleEl) roleEl.textContent = 'Not Logged In';
  }
}

const loginTrigger = document.getElementById('loginBtnTrigger');
if (loginTrigger) {
  loginTrigger.addEventListener('click', () => showLoginView(true));
}

const logoutBtn = document.getElementById('logoutBtn');
if (logoutBtn) {
  logoutBtn.addEventListener('click', function() {
    if (confirm('Are you sure you want to sign out of the Workspace?')) {
      handleUnauthorized();
      toast('You have signed out.');
    }
  });
}

const refreshBtn = document.getElementById('refreshDataBtn');
if (refreshBtn) {
  refreshBtn.addEventListener('click', function() {
    syncAllDataFromAPI();
  });
}

// ------------------------------------------
// Modal Backdrop & Close Handlers
// ------------------------------------------
document.querySelectorAll('dialog').forEach(dlg => {
  dlg.addEventListener('click', e => {
    const rect = dlg.getBoundingClientRect();
    const inDialog = (
      rect.top <= e.clientY && e.clientY <= rect.top + rect.height &&
      rect.left <= e.clientX && e.clientX <= rect.left + rect.width
    );
    if (!inDialog && dlg.id !== 'loginDialog') {
      dlg.close();
    }
  });
});

// Explicit close handler for modal buttons (close X, Cancel, etc.)
document.addEventListener('click', e => {
  const closeBtn = e.target.closest('dialog button');
  if (!closeBtn) return;
  const label = (closeBtn.getAttribute('aria-label') || '').toLowerCase();
  const text = (closeBtn.textContent || '').trim().toLowerCase();
  if (text === 'batal' || text === 'cancel' || text === '×' || text === 'x' || label.includes('tutup') || label.includes('close') || closeBtn.classList.contains('close-btn')) {
    const dlg = closeBtn.closest('dialog');
    if (dlg && dlg.id !== 'loginDialog' && typeof dlg.close === 'function') {
      dlg.close();
    }
  }
});

// ------------------------------------------
// EXPOSE ALL FUNCTIONS & VARIABLES TO WINDOW
// ------------------------------------------
Object.assign(window, {
  $, stamp, uid,
  toggleSubtaskDetails, toggleSubSubtaskNote, toggleProgressGroup,
  expandAllProgress, collapseAllProgress, groupButton,
  persist, persistNotes, refreshFolderSelect, refreshNoteFolderSelect, esc,
  normalizeNode, normalizeTaskTree, renderLevelNames, getNodeAt,
  addTreeNode, removeTreeNode, setTreeValue, renderTreeEditor, renderSubEdit,
  reset, edit, toggleTask, findNodeByPath, toggleTreeNode, renderTreeChecklist,
  levelNamesForTask, renderTaskCard, render, openProgressForFolder,
  openProgressForProject, reopenTask, reviseTask, taskPct, documentRows,
  openRegister, registerFile, registerWorkGroups, registerSection,
  renderRegister, renderDashboard, renderNotes, editNote, resetInputNoteForm,
  deleteNote, resetFolderForm, renderFolders, editFolder, deleteFolder,
  setMenu, openStatusList, showView, invalidSchedule, toast,
  localDate, matchesDeadline, countNodes, treeDepth, hasBlankNode,
  dueLabel, clearTaskFilters, focusInputSection, startNewTask, formError,
  writeDraft, scheduleDraft, discardDraft, restoreDraft, offerUndo,
  performUndo, changeTaskStatus, projectKey, taskDeadlines, syncTaskProjectTarget,
  editTaskProjectTarget, collectProjects, projectCommand, projectDate,
  renderProjects, renderProjectDetail, openProjectEditor, renderProjectStages,
  setProjectStage, attachmentButton, findAttachmentNode, mergeNodeAttachments,
  purposeLabel, editorDocumentList, editorDocumentPanel, openEditorDocuments,
  resolveAttachmentTarget, openAttachments, safeDocumentURL, attachmentDB,
  attachmentMessage, saveAttachmentMetadata, renderAttachments, formatFileSize,
  readFileBytes, triggerDownload, allAttachmentMetadata, bufferToBase64,
  ganttNodeKey, ganttRows, countDoneNodes, dateNumber, ganttDate,
  ganttAttr, renderGantt, ganttToday, ganttRelated, openGanttEditor,
  ganttHasCycle, jsArg, validateWorkspaceImport,
  // State
  ganttCollapsed, expandedProgressGroups, collapsedSubtaskDetails, collapsedSubSubtaskNotes,
  // Sync & Modal
  syncAllDataFromAPI, apiRequest, showLoginView
});

// App Bootstrapping
async function initApp() {
  document.getElementById('btnExpandAllProgress')?.addEventListener('click', expandAllProgress);
  document.getElementById('btnCollapseAllProgress')?.addEventListener('click', collapseAllProgress);
  document.getElementById('btnInputTask')?.addEventListener('click', () => {
    showView('inputView');
    if ($('inputProjectSection')) $('inputProjectSection').open = true;
    $('title')?.focus();
  });

  const savedUser = localStorage.getItem('imx_user');
  if (savedUser) {
    try { currentUser = JSON.parse(savedUser); updateUserUI(); } catch (e) {}
  }

  if (!authToken) {
    updateUserUI();
    showLoginView(true);
    return;
  }

  try {
    const verifiedUser = await apiRequest('/auth/me');
    currentUser = verifiedUser;
    localStorage.setItem('imx_user', JSON.stringify(currentUser));
    updateUserUI();
    showLoginView(false);
    await syncAllDataFromAPI();
  } catch (err) {
    console.warn('Auth verify error:', err.message);
    handleUnauthorized();
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initApp);
} else {
  initApp();
}
