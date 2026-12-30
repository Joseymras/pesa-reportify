import {useRef,useState} from 'react';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {supabase} from '@/integrations/supabase/client';
import {useAuth} from '@/context/AuthContext';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Label} from '@/components/ui/label';
import {Textarea} from '@/components/ui/textarea';
import {Select,SelectContent,SelectItem,SelectTrigger,SelectValue} from '@/components/ui/select';
import ContributionReportView from './ContributionReportView';
import {ContributionReport,REPORT_TEMPLATES,reportPdf,reportCsv,downloadBlob,reportFilename,shareMessage} from '@/lib/reports';
import {getMyPlan,canUseTemplate} from '@/lib/entitlements';
import {trackEvent} from '@/lib/analytics';
import {toPng} from 'html-to-image';
import {toast} from 'sonner';
import type {Json} from '@/integrations/supabase/types';
export function ReportActions({report,publicUrl}:{report:ContributionReport;publicUrl?:string}) {
 const ref=useRef<HTMLDivElement>(null);const [busy,setBusy]=useState(false);const {user}=useAuth();
 const action=async(kind:string,fn:()=>void|Promise<void>)=>{setBusy(true);try{await fn();trackEvent('report_downloaded',user?.id,{format:kind});}catch(e){toast.error(e instanceof Error?e.message:'Export failed');}finally{setBusy(false);}};
 return <div className="space-y-4"><div className="flex flex-wrap gap-2 print:hidden">
 <Button disabled={busy} onClick={()=>action('pdf',()=>{reportPdf(report).save(reportFilename(report)+'.pdf');})}>Download PDF</Button>
 <Button variant="outline" disabled={busy} onClick={()=>action('csv',()=>downloadBlob(new Blob([reportCsv(report)],{type:'text/csv;charset=utf-8'}),reportFilename(report)+'.csv'))}>Download CSV</Button>
 <Button variant="outline" disabled={busy} onClick={()=>action('png',async()=>{const node=ref.current;if(!node)return; // Split long reports into images of 40 contributors.
 const pages=Math.max(1,Math.ceil(report.contributors.length/40));for(let i=0;i<pages;i++){const clone=node.cloneNode(true) as HTMLElement;const rows=Array.from(clone.querySelectorAll('tbody tr'));rows.forEach((r,index)=>{if(index<i*40||index>=(i+1)*40)r.remove();});clone.style.width='900px';clone.style.position='fixed';clone.style.left='-10000px';document.body.appendChild(clone);try{const url=await toPng(clone,{pixelRatio:1,backgroundColor:'#ffffff',skipFonts:true});downloadBlob(await (await fetch(url)).blob(),reportFilename(report)+(pages>1?`-${i+1}`:'')+'.png');}finally{clone.remove();}}})}>Download Image</Button>
 <Button variant="outline" onClick={()=>{window.open('https://wa.me/?text='+encodeURIComponent(shareMessage(report,publicUrl)),'_blank','noopener,noreferrer');trackEvent('whatsapp_share_clicked',user?.id);}}>Share on WhatsApp</Button>
 <Button variant="outline" onClick={()=>navigator.clipboard.writeText(shareMessage(report,publicUrl)).then(()=>toast.success('Message copied')).catch(()=>toast.error('Clipboard unavailable'))}>Copy Message</Button>
 {publicUrl&&<Button variant="outline" onClick={()=>navigator.clipboard.writeText(publicUrl).then(()=>toast.success('Link copied')).catch(()=>toast.error('Clipboard unavailable'))}>Copy Public Link</Button>}
 </div><p className="text-xs text-muted-foreground print:hidden">WhatsApp opens a message for you to choose a recipient or group. Attach downloaded files manually.</p><div ref={ref}><ContributionReportView report={report}/></div></div>;
}
export default function ContributionReports({groupId,snapshot}:{groupId:string;snapshot:ContributionReport}) {
 const {user}=useAuth();const qc=useQueryClient();const [title,setTitle]=useState(snapshot.title);const [template,setTemplate]=useState('general');const [thanks,setThanks]=useState('Thank you for your generous contributions.');const [selected,setSelected]=useState<string|null>(null);const [busy,setBusy]=useState(false);
 const plan=useQuery({queryKey:['plan',user?.id],queryFn:()=>getMyPlan(user?.id)});
 const reports=useQuery({queryKey:['reports',groupId],queryFn:async()=>{const {data,error}=await supabase.from('reports').select('*').eq('group_id',groupId).order('created_at',{ascending:false}).order('id').limit(50);if(error)throw error;return data;}});
 const saved=reports.data?.find(r=>r.id===selected);const preview:ContributionReport=saved?saved.snapshot as unknown as ContributionReport:{...snapshot,title,template,thankYou:thanks};
 async function save(){if(!title.trim())return toast.error('Enter a report title');if(!plan.data||!canUseTemplate(plan.data,template))return toast.error('Upgrade for this template');setBusy(true);try{const {data,error}=await supabase.from('reports').insert({user_id:user.id,group_id:groupId,title:title.trim(),template,snapshot:preview as unknown as Json}).select().single();if(error)throw error;setSelected(data.id);await qc.invalidateQueries({queryKey:['reports',groupId]});trackEvent('report_generated',user.id);toast.success('Report saved');}catch(e){toast.error(e.message);}finally{setBusy(false);}}
 async function toggle(){if(!saved)return;if(!saved.is_public&&!plan.data?.publicReports)return toast.error('Upgrade to share public reports');setBusy(true);try{const {error}=await supabase.from('reports').update({is_public:!saved.is_public,public_slug:saved.public_slug||crypto.randomUUID()}).eq('id',saved.id);if(error)throw error;await qc.invalidateQueries({queryKey:['reports',groupId]});toast.success(saved.is_public?'Report is private':'Public link enabled');}catch(e){toast.error(e.message);}finally{setBusy(false);}}
 return <div className="space-y-6"><div className="flex flex-wrap gap-2"><Button variant="outline" onClick={()=>setSelected(null)}>New Report</Button>{reports.data?.map(r=><Button key={r.id} variant={selected===r.id?'default':'outline'} onClick={()=>setSelected(r.id)}>{r.title}</Button>)}</div>{reports.isError&&<p role="alert">Could not load saved reports.</p>}
 {!saved&&<div className="grid gap-4 md:grid-cols-2"><div><Label htmlFor="report-title">Report title</Label><Input id="report-title" value={title} onChange={e=>setTitle(e.target.value)}/></div><div><Label>Template</Label><Select value={template} onValueChange={setTemplate}><SelectTrigger aria-label="Report template"><SelectValue/></SelectTrigger><SelectContent>{REPORT_TEMPLATES.map(t=><SelectItem key={t.id} value={t.id}>{t.name}{plan.data&&!canUseTemplate(plan.data,t.id)?' (Premium)':''}</SelectItem>)}</SelectContent></Select></div><div><Label htmlFor="thank-you">Thank-you note</Label><Textarea id="thank-you" value={thanks} onChange={e=>setThanks(e.target.value)}/></div><div className="self-end"><Button disabled={busy} onClick={save}>Save Report</Button></div></div>}
 {saved&&<div className="flex items-center gap-3"><Button disabled={busy} variant="outline" onClick={toggle}>{saved.is_public?'Make Private':'Enable Public Link'}</Button><span className="text-sm">{saved.is_public?'Public — contribution names and totals only':'Private — only you can view'}</span><Button variant="destructive" disabled={busy} onClick={async()=>{if(!confirm('Delete this saved report?'))return;const {error}=await supabase.from('reports').delete().eq('id',saved.id);if(error)return toast.error(error.message);setSelected(null);qc.invalidateQueries({queryKey:['reports',groupId]});}}>Delete Report</Button></div>}
 <ReportActions report={preview} publicUrl={saved?.is_public?`${window.location.origin}/r/${saved.public_slug}`:undefined}/></div>;
}
