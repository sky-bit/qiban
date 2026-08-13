import { useAuth } from "@/_core/hooks/useAuth";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { trpc } from "@/lib/trpc";
import { ArrowLeft, Building2, ExternalLink, FileUp, Landmark, LockKeyhole, QrCode, ShieldCheck, UserRound } from "lucide-react";
import { type ChangeEvent, useState } from "react";
import { toast } from "sonner";
import { useLocation, useRoute } from "wouter";

type Provider = "enterprise_credit" | "personal_credit" | "jellyfish_report";

const providerLabel: Record<Provider, string> = {
  enterprise_credit: "企业征信",
  personal_credit: "个人征信",
  jellyfish_report: "水母报告",
};

const queryTargets: Record<Exclude<Provider, "jellyfish_report">, { title: string; description: string; url: string; icon: typeof Building2 }> = {
  enterprise_credit: {
    title: "企业征信查询",
    description: "前往中国人民银行征信中心官方服务入口，按其页面规则完成企业信用信息查询。",
    url: "https://www.pbccrc.org.cn/",
    icon: Building2,
  },
  personal_credit: {
    title: "个人征信查询",
    description: "前往中国人民银行征信中心互联网个人信用信息服务平台；请仅由获得本人授权的人员操作。",
    url: "https://ipcrs.pbccrc.org.cn/",
    icon: UserRound,
  },
};

export default function LoanAssessmentPage() {
  const { loading, isAuthenticated } = useAuth();
  const [, params] = useRoute("/companies/:companyId/loan-assessment");
  const [, navigate] = useLocation();
  const companyId = Number(params?.companyId);
  const companyQuery = trpc.companies.getById.useQuery({ companyId }, { enabled: isAuthenticated && companyId > 0 });
  const eventsQuery = trpc.loanAssessments.listMine.useQuery(
    { companyId },
    { enabled: isAuthenticated && companyId > 0 && companyQuery.data?.status === "active" },
  );
  const openQuery = trpc.loanAssessments.recordQueryOpen.useMutation();
  const recordReturned = trpc.loanAssessments.recordFileReturned.useMutation();
  const [consent, setConsent] = useState(false);
  const [provider, setProvider] = useState<Provider>("enterprise_credit");
  const [uploading, setUploading] = useState(false);
  const company = companyQuery.data;

  if (loading || companyQuery.isLoading) return <Loading />;
  if (!isAuthenticated) return <Access title="需要登录" description="请以企业客户账号登录后使用贷款评估服务。" action="返回企业中心" onAction={() => navigate("/")} />;
  if (!company || companyQuery.isError) return <Access title="无法打开贷款评估" description="当前企业不存在、尚未同步，或您没有访问权限。" action="返回企业中心" onAction={() => navigate("/")} />;
  if (company.status !== "active") return <Access title="企业服务尚未开通" description="企业认证通过后才可使用贷款评估入口与文件回传功能。" action="返回企业中心" onAction={() => navigate("/")} />;

  async function recordExternalOpen(target: Exclude<Provider, "jellyfish_report">) {
    if (!consent) return toast.error("请先确认已获得查询授权并理解隐私提示");
    try {
      await openQuery.mutateAsync({ companyId, provider: target, consent: true });
      window.open(queryTargets[target].url, "_blank", "noopener,noreferrer");
      await eventsQuery.refetch();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "无法记录查询入口访问");
    }
  }

  async function recordJellyfishOpen() {
    if (!consent) return toast.error("请先确认已获得企业授权并理解隐私提示");
    try {
      await openQuery.mutateAsync({ companyId, provider: "jellyfish_report", consent: true });
      await eventsQuery.refetch();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "无法记录水母报告入口访问");
    }
  }

  async function uploadReturn(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!consent) return toast.error("请先确认已获得必要授权并理解隐私提示");
    if (!["image/jpeg", "image/png", "application/pdf"].includes(file.type)) return toast.error("仅支持 JPG、PNG 或 PDF 文件");
    if (file.size > 10 * 1024 * 1024) return toast.error("回传文件不得超过 10 MB");

    setUploading(true);
    try {
      const response = await fetch("/api/files/loan-assessments", {
        method: "PUT",
        headers: {
          "Content-Type": file.type,
          "X-File-Name": encodeURIComponent(file.name),
          "X-Company-Id": String(companyId),
        },
        body: file,
      });
      const result = await response.json() as { file?: { id: string }; message?: string };
      if (!response.ok || !result.file) throw new Error(result.message || "回传文件上传失败");
      await recordReturned.mutateAsync({ companyId, provider, fileId: result.file.id, consent: true });
      await eventsQuery.refetch();
      toast.success("回传文件已私有保存并记录到贷款评估历史");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "回传文件处理失败");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#f7f9fc] text-slate-950">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-16 max-w-7xl items-center px-6 lg:px-8">
          <Button variant="ghost" size="sm" className="gap-2" onClick={() => navigate(`/companies/${companyId}`)}>
            <ArrowLeft className="h-4 w-4" />返回企业驾驶舱
          </Button>
          <div className="ml-4 flex items-center gap-2 border-l border-slate-200 pl-4">
            <Landmark className="h-4 w-4 text-indigo-700" />
            <span className="text-sm font-medium">贷款评估</span>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-6 py-10 lg:px-8">
        <section className="rounded-[1.75rem] bg-[#15264b] px-7 py-8 text-white">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <p className="text-sm font-medium text-indigo-200">企业金融服务</p>
              <h1 className="mt-2 text-3xl font-semibold tracking-tight">贷款评估与资料回传</h1>
              <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-300">为 {company.name} 提供外部信用查询入口和查询结果私有回传。平台不代为查询、获取或处理征信报告内容。</p>
            </div>
            <Badge variant="outline" className="w-fit border-emerald-300/40 bg-emerald-300/10 text-emerald-100">企业数据隔离</Badge>
          </div>
        </section>

        <Card className="mt-6 border-amber-200 bg-amber-50">
          <CardContent className="flex gap-3 p-5">
            <LockKeyhole className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
            <div>
              <p className="font-semibold text-amber-950">授权与隐私提示</p>
              <p className="mt-1 text-sm leading-6 text-amber-900">使用外部查询入口前，请确认您已获得企业或个人的合法授权。个人征信仅可由本人或依法授权的人员查询。平台只记录入口访问、授权版本和您主动回传的文件，不会自动获取外部报告。</p>
              <label className="mt-4 flex cursor-pointer items-start gap-2 text-sm text-amber-950">
                <Checkbox checked={consent} onCheckedChange={value => setConsent(value === true)} />
                <span>我已获得必要授权，并同意按上述方式记录本次贷款评估操作。</span>
              </label>
            </div>
          </CardContent>
        </Card>

        <section className="mt-6 grid gap-5 lg:grid-cols-3">
          {(Object.entries(queryTargets) as Array<[Exclude<Provider, "jellyfish_report">, typeof queryTargets.enterprise_credit]>).map(([key, target]) => (
            <QueryCard key={key} target={target} onOpen={() => recordExternalOpen(key)} busy={openQuery.isPending} />
          ))}
          <Card className="border-slate-200 bg-white">
            <CardHeader><CardTitle className="flex items-center gap-2"><QrCode className="h-5 w-5 text-indigo-700" />水母报告查询</CardTitle><CardDescription>关注水母报告公众号后，按公众号指引免费查询精准报告。</CardDescription></CardHeader>
            <CardContent>
              <img src="/manus-storage/jellyfish-report-qr_8e416d1c.png" alt="水母报告公众号二维码" className="mx-auto w-40 rounded-xl border border-slate-200 bg-white p-2" />
              <Button className="mt-4 w-full bg-indigo-700 hover:bg-indigo-800" onClick={recordJellyfishOpen} disabled={openQuery.isPending}><QrCode className="mr-2 h-4 w-4" />记录扫码并查看二维码</Button>
            </CardContent>
          </Card>
        </section>

        <section className="mt-6 grid gap-5 lg:grid-cols-[.9fr_1.1fr]">
          <Card className="border-slate-200 bg-white">
            <CardHeader><CardTitle className="flex items-center gap-2"><FileUp className="h-5 w-5 text-indigo-700" />回传查询结果</CardTitle><CardDescription>上传的报告只属于当前企业，可由平台超级管理员按企业审计查看。</CardDescription></CardHeader>
            <CardContent className="space-y-4">
              <div>
                <Label>文件来源</Label>
                <select className="mt-2 h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={provider} onChange={event => setProvider(event.target.value as Provider)}>
                  <option value="enterprise_credit">企业征信查询</option><option value="personal_credit">个人征信查询</option><option value="jellyfish_report">水母报告</option>
                </select>
              </div>
              <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-indigo-300 bg-indigo-50/40 px-4 py-7 text-sm font-medium text-indigo-800 hover:bg-indigo-50">
                <FileUp className="h-5 w-5" />{uploading ? "正在私有保存…" : "选择并回传查询文件"}
                <input className="sr-only" type="file" accept="image/jpeg,image/png,application/pdf" disabled={uploading} onChange={uploadReturn} />
              </label>
            </CardContent>
          </Card>
          <Card className="border-slate-200 bg-white">
            <CardHeader><CardTitle className="flex items-center gap-2"><ShieldCheck className="h-5 w-5 text-emerald-700" />当前企业操作记录</CardTitle><CardDescription>仅展示本企业的入口访问与回传记录。</CardDescription></CardHeader>
            <CardContent>
              {eventsQuery.isLoading ? <p className="py-8 text-center text-sm text-slate-500">正在读取操作记录…</p> : eventsQuery.isError ? <p className="py-8 text-center text-sm text-rose-700">暂时无法读取操作记录，请稍后重试。</p> : (eventsQuery.data ?? []).length === 0 ? <p className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-5 py-10 text-center text-sm text-slate-500">尚未记录贷款评估操作。</p> : (
                <div className="divide-y">
                  {(eventsQuery.data ?? []).map(item => (
                    <div className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between" key={item.event.id}>
                      <div><p className="font-medium">{providerLabel[item.event.provider]} · {item.event.eventType === "query_opened" ? "已访问查询入口" : "已回传文件"}</p><p className="mt-1 text-xs text-slate-500">{new Date(item.event.createdAt).toLocaleString("zh-CN")}</p></div>
                      {item.file && <a className="text-sm font-medium text-indigo-700 hover:underline" href={`/api/files/${item.file.id}?companyId=${companyId}`} target="_blank" rel="noreferrer">查看文件</a>}
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </section>
      </main>
    </div>
  );
}

function QueryCard({ target, onOpen, busy }: { target: { title: string; description: string; icon: typeof Building2 }; onOpen: () => void; busy: boolean }) {
  const Icon = target.icon;
  return <Card className="border-slate-200 bg-white"><CardHeader><CardTitle className="flex items-center gap-2"><Icon className="h-5 w-5 text-blue-700" />{target.title}</CardTitle><CardDescription>{target.description}</CardDescription></CardHeader><CardContent><Button variant="outline" className="w-full border-blue-200 text-blue-800 hover:bg-blue-50" onClick={onOpen} disabled={busy}><ExternalLink className="mr-2 h-4 w-4" />前往官方查询入口</Button></CardContent></Card>;
}

function Loading() { return <div className="grid min-h-screen place-items-center bg-[#f7f9fc]"><div className="h-9 w-9 animate-spin rounded-full border-2 border-indigo-700 border-t-transparent" /></div>; }
function Access({ title, description, action, onAction }: { title: string; description: string; action: string; onAction: () => void }) { return <div className="grid min-h-screen place-items-center bg-[#f7f9fc] px-6"><Card className="w-full max-w-md"><CardHeader><CardTitle>{title}</CardTitle><CardDescription>{description}</CardDescription></CardHeader><CardContent><Button className="w-full bg-indigo-700" onClick={onAction}>{action}</Button></CardContent></Card></div>; }
