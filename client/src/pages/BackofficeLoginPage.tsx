import { useAuth } from "@/_core/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { trpc } from "@/lib/trpc";
import { ArrowLeft, KeyRound, ShieldCheck } from "lucide-react";
import { FormEvent, useState } from "react";
import { toast } from "sonner";
import { useLocation } from "wouter";

export default function BackofficeLoginPage() {
  const [, navigate] = useLocation();
  const { refresh } = useAuth();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [mustChange, setMustChange] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const login = trpc.backofficeAuth.login.useMutation();
  const changePassword = trpc.backofficeAuth.changePassword.useMutation();

  async function completeLogin(role: "super_admin" | "agency_operator") {
    await refresh();
    navigate(role === "super_admin" ? "/admin" : "/admin/services");
  }

  async function submitLogin(event: FormEvent) {
    event.preventDefault();
    try {
      const result = await login.mutateAsync({ username, password });
      if (result.mustChangePassword) {
        setMustChange(true);
        toast.message("请先设置新的后台密码");
      } else {
        await completeLogin(result.user.role);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "后台登录失败");
    }
  }

  async function submitPasswordChange(event: FormEvent) {
    event.preventDefault();
    if (newPassword !== confirmPassword) {
      toast.error("两次输入的新密码不一致");
      return;
    }
    try {
      await changePassword.mutateAsync({ currentPassword: password, newPassword });
      const result = await login.mutateAsync({ username, password: newPassword });
      await completeLogin(result.user.role);
      toast.success("后台密码已更新");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "密码更新失败");
    }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-slate-950 px-4 py-10 text-slate-950">
      <Card className="w-full max-w-md border-slate-700 bg-white shadow-2xl">
        <CardHeader className="space-y-3 border-b border-slate-100 bg-slate-50/70">
          <div className="grid h-11 w-11 place-items-center rounded-xl bg-slate-950 text-white"><ShieldCheck className="h-5 w-5" /></div>
          <div><CardTitle>后台管理登录</CardTitle><CardDescription className="mt-1.5">仅限企伴超级管理员和已开通的代理记账机构账号。客户账号请返回企业服务中心登录。</CardDescription></div>
        </CardHeader>
        <CardContent className="pt-6">
          {mustChange ? (
            <form className="space-y-4" onSubmit={submitPasswordChange}>
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm leading-6 text-amber-900">为保护后台数据，初始化密码仅可使用一次。请立即设置符合安全要求的新密码。</div>
              <div className="space-y-2"><Label htmlFor="new-backoffice-password">新密码</Label><Input id="new-backoffice-password" type="password" autoComplete="new-password" value={newPassword} onChange={event => setNewPassword(event.target.value)} minLength={10} required /></div>
              <div className="space-y-2"><Label htmlFor="confirm-backoffice-password">确认新密码</Label><Input id="confirm-backoffice-password" type="password" autoComplete="new-password" value={confirmPassword} onChange={event => setConfirmPassword(event.target.value)} minLength={10} required /></div>
              <Button type="submit" className="w-full bg-slate-950 hover:bg-slate-800" disabled={changePassword.isPending || login.isPending}>{changePassword.isPending || login.isPending ? "正在更新…" : "更新密码并进入后台"}</Button>
            </form>
          ) : (
            <form className="space-y-4" onSubmit={submitLogin}>
              <div className="space-y-2"><Label htmlFor="backoffice-username">后台账号</Label><Input id="backoffice-username" autoComplete="username" value={username} onChange={event => setUsername(event.target.value)} placeholder="例如：admin" required /></div>
              <div className="space-y-2"><Label htmlFor="backoffice-password">密码</Label><Input id="backoffice-password" type="password" autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} required /></div>
              <Button type="submit" className="w-full gap-2 bg-slate-950 hover:bg-slate-800" disabled={login.isPending}><KeyRound className="h-4 w-4" />{login.isPending ? "正在验证…" : "登录后台"}</Button>
            </form>
          )}
          <Button variant="ghost" className="mt-4 w-full gap-2 text-slate-600" onClick={() => navigate("/")}><ArrowLeft className="h-4 w-4" />返回客户服务中心</Button>
        </CardContent>
      </Card>
    </main>
  );
}
