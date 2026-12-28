(() => {
  const $ = (s) => document.querySelector(s);
  const apiConfig = window.GHALAMYAR_API_CONFIG || {baseUrl:"",token:""};
  const request = async (path, payload) => {
    const headers = {"Content-Type":"application/json"};
    if (apiConfig.token) headers.Authorization = `Bearer ${apiConfig.token}`;
    const response = await fetch(`${(apiConfig.baseUrl || "").replace(/\/$/,"")}${path}`, {method:"POST",headers,body:JSON.stringify(payload)});
    const data = await response.json().catch(()=>({}));
    if (!response.ok) throw new Error(data.detail || `HTTP ${response.status}`);
    return data;
  };
  let currentReport = null;
  const reportBox = $('#gyxReportResult');
  const nav = $('#gyxReportsNav');
  const section = $('#channelReportsSection');
  function showSection(){
    document.querySelectorAll('.main > .section').forEach(el => el.classList.remove('gyx-active'));
    section.classList.add('gyx-active');
    document.querySelectorAll('.bottomnav .navitem').forEach(el=>el.classList.toggle('active',el===nav));
    section.scrollIntoView({behavior:'smooth',block:'start'});
  }
  nav?.addEventListener('click', showSection);
  document.querySelectorAll('.bottomnav .navitem[data-go]').forEach(btn=>{
    if(btn===nav) return;
    btn.addEventListener('click',()=>section.classList.remove('gyx-active'));
  });
  $('#gyxAnalyzeBtn')?.addEventListener('click', async () => {
    const url=$('#gyxChannelUrl').value.trim();
    const samples=$('#gyxSamples').value.split(/\n+/).map(x=>x.trim()).filter(Boolean);
    if(!url && !samples.length){reportBox.textContent='پیوند کانال یا نمونه پست‌ها را وارد کنید.';return;}
    const btn=$('#gyxAnalyzeBtn'); btn.disabled=true; btn.textContent='در حال بررسی...'; reportBox.textContent='در حال تهیه گزارش...';
    try{
      const data=await request('/api/extensions/channel-report',{url:url || '@sample',samples});
      currentReport=data.report;
      const r=data.report;
      reportBox.replaceChildren();
      const title=document.createElement('h3'); title.textContent=r.title || 'گزارش کانال'; reportBox.append(title);
      const stats=document.createElement('div'); stats.className='gyx-stat';
      [[String(r.posts_analyzed),'پست بررسی‌شده'],[String(r.posts_requested),'هدف بررسی']].forEach(([v,l])=>{const d=document.createElement('div');const b=document.createElement('b');b.textContent=v;const sm=document.createElement('span');sm.textContent=l;d.append(b,sm);stats.append(d)}); reportBox.append(stats);
      const style=document.createElement('p'); style.textContent='سبک محتوا: '+(r.style_summary || 'اطلاعات کافی در دسترس نیست'); reportBox.append(style);
      const audience=document.createElement('p'); audience.textContent='مخاطب: '+(r.audience || 'نامشخص'); reportBox.append(audience);
      (r.limitations||[]).forEach(t=>{const p=document.createElement('p');p.className='gyx-note';p.textContent=t;reportBox.append(p)});
      (r.posts||[]).forEach((post,i)=>{const p=document.createElement('div');p.className='gyx-post';p.textContent=`${i+1}. ${post}`;reportBox.append(p)});
      $('#gyxSuggestBtn').disabled=false;
    }catch(e){reportBox.textContent='تهیه گزارش ناموفق بود: '+e.message; reportBox.classList.add('gyx-error');}
    finally{btn.disabled=false;btn.textContent='تهیه گزارش کانال';}
  });
  $('#gyxSuggestBtn')?.addEventListener('click',async()=>{
    const goal=$('#gyxGoal').value.trim(); if(!goal){$('#gyxSuggestedText').value='ابتدا موضوع یا اطلاعات گزارش را وارد کنید.';return;}
    if(!currentReport){$('#gyxSuggestedText').value='ابتدا گزارش کانال را تهیه کنید.';return;}
    const btn=$('#gyxSuggestBtn');btn.disabled=true;btn.textContent='در حال تولید...';
    try{const data=await request('/api/extensions/channel-suggestion',{report:currentReport,goal,tone:$('#gyxTone').value});$('#gyxSuggestedText').value=data.text||'';}
    catch(e){$('#gyxSuggestedText').value='تولید متن ناموفق بود: '+e.message;}
    finally{btn.disabled=false;btn.textContent='تولید پیشنهاد متن';}
  });
})();
