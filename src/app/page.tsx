"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";

type User = {
  id: string;
  name: string;
  phone: string;
  role: "pending" | "supervisor" | "advisor" | "provider";
  status: "pending" | "active";
  staffProfile?: Staff | null;
};

type ProviderType = { id: string; name: string; active: boolean };
type Staff = {
  id: string;
  name: string;
  phone: string;
  role: "advisor" | "provider";
  active: boolean;
  userId?: string | null;
  providerTypeId?: string | null;
  providerType?: ProviderType | null;
};
type Slot = { providerId: string; date: string; startTime: string; endTime: string; status: string };
type Assignment = {
  id: string;
  providerId: string;
  advisorId: string;
  date: string;
  startTime: string;
  endTime: string;
  area: string;
  customerName: string;
  customerPhone?: string;
  serviceContent: string;
  notes?: string;
};
type WeekData = {
  dates: string[];
  timeSlots: { startTime: string; endTime: string }[];
  providers: Staff[];
  slots: Slot[];
  assignments: Assignment[];
  providerTypes: ProviderType[];
  setting: { dayStart: string; dayEnd: string; intervalMinutes: number };
};

const roleLabels: Record<string, string> = {
  pending: "待授权",
  supervisor: "主管",
  advisor: "销售顾问",
  provider: "服务人员",
};

const quickRanges = [
  ["day", "整天"],
  ["morning", "上午"],
  ["afternoon", "下午"],
  ["evening", "晚上"],
];

async function api<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options?.headers || {}),
    },
  });
  const data = await response.json();
  if (!response.ok || data.error) throw new Error(data.error || "请求失败");
  return data;
}

export default function Home() {
  const [user, setUser] = useState<User | null>(null);
  const [mode, setMode] = useState<"login" | "register">("login");
  const [message, setMessage] = useState("");
  const [week, setWeek] = useState<WeekData | null>(null);
  const [selectedType, setSelectedType] = useState("");
  const [selectedProvider, setSelectedProvider] = useState("");
  const [tab, setTab] = useState<"overview" | "availability" | "assign" | "admin">("overview");

  const active = user?.status === "active" && user.role !== "pending";

  async function loadMe() {
    const data = await api<{ user: User | null }>("/api/auth/me");
    setUser(data.user);
  }

  async function loadWeek(providerId = selectedProvider, providerTypeId = selectedType) {
    const params = new URLSearchParams();
    if (providerId) params.set("providerId", providerId);
    if (providerTypeId && !providerId) params.set("providerTypeId", providerTypeId);
    const data = await api<WeekData>(`/api/schedule/week?${params}`);
    setWeek(data);
    if (!providerId && data.providers[0]) setSelectedProvider(data.providers[0].id);
  }

  useEffect(() => {
    loadMe().catch(() => undefined);
  }, []);

  useEffect(() => {
    if (user) loadWeek().catch((error) => setMessage(error.message));
  }, [user]);

  const providerOptions = week?.providers ?? [];
  const chosenProvider = providerOptions.find((item) => item.id === selectedProvider) || providerOptions[0];

  return (
    <main>
      <header className="topbar">
        <div>
          <p className="eyebrow">周一至周日 · 09:00-21:00 默认服务时间</p>
          <h1>服务排班表管理平台</h1>
        </div>
        {user && (
          <div className="userbox">
            <strong>{user.name}</strong>
            <span>{roleLabels[user.role]} · {user.status === "active" ? "已授权" : "待主管授权"}</span>
            <button onClick={async () => { await api("/api/auth/logout", { method: "POST" }); setUser(null); }}>退出</button>
          </div>
        )}
      </header>

      {message && <div className="toast" onClick={() => setMessage("")}>{message}</div>}

      {!user ? (
        <AuthPanel mode={mode} setMode={setMode} onDone={loadMe} setMessage={setMessage} />
      ) : (
        <>
          {!active && <PendingPanel />}

          <nav className="tabs">
            <button className={tab === "overview" ? "active" : ""} onClick={() => setTab("overview")}>排期总览</button>
            {user.role === "provider" && <button className={tab === "availability" ? "active" : ""} onClick={() => setTab("availability")}>我的空闲</button>}
            {(user.role === "advisor" || user.role === "supervisor") && active && <button className={tab === "assign" ? "active" : ""} onClick={() => setTab("assign")}>销售派单</button>}
            {user.role === "supervisor" && active && <button className={tab === "admin" ? "active" : ""} onClick={() => setTab("admin")}>主管后台</button>}
          </nav>

          {tab === "overview" && week && (
            <section className="panel">
              <div className="toolbar">
                <select value={selectedType} onChange={(event) => { setSelectedType(event.target.value); setSelectedProvider(""); loadWeek("", event.target.value); }}>
                  <option value="">全部类型</option>
                  {week.providerTypes.map((type) => <option value={type.id} key={type.id}>{type.name}</option>)}
                </select>
                <select value={selectedProvider} onChange={(event) => { setSelectedProvider(event.target.value); loadWeek(event.target.value, ""); }}>
                  <option value="">总览表</option>
                  {providerOptions.map((provider) => <option value={provider.id} key={provider.id}>{provider.name}</option>)}
                </select>
                <button onClick={() => loadWeek()}>刷新</button>
              </div>
              <ScheduleGrid week={week} editable={false} />
            </section>
          )}

          {tab === "availability" && week && chosenProvider && (
            <AvailabilityPanel
              provider={chosenProvider}
              week={week}
              setMessage={setMessage}
              reload={() => loadWeek(chosenProvider.id, "")}
            />
          )}

          {tab === "assign" && week && (
            <AssignPanel
              week={week}
              providerId={selectedProvider || chosenProvider?.id || ""}
              setProviderId={setSelectedProvider}
              setMessage={setMessage}
              reload={() => loadWeek(selectedProvider, "")}
            />
          )}

          {tab === "admin" && user.role === "supervisor" && (
            <AdminPanel setMessage={setMessage} reloadWeek={() => loadWeek()} />
          )}
        </>
      )}
    </main>
  );
}

function AuthPanel({ mode, setMode, onDone, setMessage }: {
  mode: "login" | "register";
  setMode: (mode: "login" | "register") => void;
  onDone: () => void;
  setMessage: (message: string) => void;
}) {
  const [loginKind, setLoginKind] = useState<"password" | "sms">("password");

  async function sendCode(phone: string, purpose: string) {
    const data = await api<{ devCode: string }>("/api/auth/sms/send", {
      method: "POST",
      body: JSON.stringify({ phone, purpose }),
    });
    setMessage(`模拟验证码：${data.devCode}`);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = Object.fromEntries(new FormData(event.currentTarget).entries());
    try {
      if (mode === "register") {
        await api("/api/auth/register", { method: "POST", body: JSON.stringify(form) });
      } else if (loginKind === "password") {
        await api("/api/auth/login/password", { method: "POST", body: JSON.stringify(form) });
      } else {
        await api("/api/auth/login/sms", { method: "POST", body: JSON.stringify(form) });
      }
      await onDone();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "操作失败");
    }
  }

  return (
    <section className="auth">
      <form onSubmit={submit}>
        <h2>{mode === "register" ? "注册账号" : "登录平台"}</h2>
        {mode === "register" && <input name="name" placeholder="姓名" required />}
        <input name="phone" placeholder="手机号" required />
        {mode === "login" && (
          <div className="segmented">
            <button type="button" className={loginKind === "password" ? "active" : ""} onClick={() => setLoginKind("password")}>密码登录</button>
            <button type="button" className={loginKind === "sms" ? "active" : ""} onClick={() => setLoginKind("sms")}>验证码登录</button>
          </div>
        )}
        {(mode === "register" || loginKind === "password") && <input name="password" type="password" placeholder="登录密码" required />}
        {(mode === "register" || loginKind === "sms") && (
          <div className="inline">
            <input name="code" placeholder="验证码" />
            <button type="button" onClick={() => {
              const phone = (document.querySelector("input[name='phone']") as HTMLInputElement)?.value;
              sendCode(phone, mode === "register" ? "register" : "login").catch((error) => setMessage(error.message));
            }}>获取验证码</button>
          </div>
        )}
        <button type="submit">{mode === "register" ? "注册并登录" : "登录"}</button>
        <button type="button" className="link" onClick={() => setMode(mode === "register" ? "login" : "register")}>
          {mode === "register" ? "已有账号，去登录" : "没有账号，去注册"}
        </button>
      </form>
    </section>
  );
}

function PendingPanel() {
  return (
    <section className="notice">
      账号已注册成功，当前需要主管授权后才能编辑。授权前排班区为空表格，仅可查看。
    </section>
  );
}

function ScheduleGrid({ week }: { week: WeekData; editable: boolean }) {
  const slotKey = (providerId: string, date: string, start: string) => `${providerId}-${date}-${start}`;
  const slotMap = useMemo(() => new Map(week.slots.map((slot) => [slotKey(slot.providerId, slot.date, slot.startTime), slot])), [week]);
  const assignMap = useMemo(() => new Map(week.assignments.map((item) => [slotKey(item.providerId, item.date, item.startTime), item])), [week]);

  return (
    <div className="schedule">
      <div className="schedule-head">
        <div>人员</div>
        {week.dates.map((date) => <div key={date}>{date.slice(5)}</div>)}
      </div>
      {week.providers.map((provider) => (
        <div className="schedule-row" key={provider.id}>
          <div className="provider-name">
            <strong>{provider.name}</strong>
            <span>{provider.providerType?.name || "未分类"}</span>
          </div>
          {week.dates.map((date) => (
            <div className="daycell" key={date}>
              {week.timeSlots.map((time) => {
                const assignment = assignMap.get(slotKey(provider.id, date, time.startTime));
                const slot = slotMap.get(slotKey(provider.id, date, time.startTime));
                const state = assignment ? "booked" : slot?.status === "available" ? "available" : slot?.status === "unavailable" ? "blocked" : "empty";
                return (
                  <div className={`timepill ${state}`} key={time.startTime} title={assignment?.serviceContent || state}>
                    <span>{time.startTime}</span>
                    <b>{assignment ? assignment.customerName : state === "available" ? "空闲" : state === "blocked" ? "不可用" : "未提交"}</b>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      ))}
      {week.providers.length === 0 && <div className="empty">暂无可查看排班</div>}
    </div>
  );
}

function AvailabilityPanel({ provider, week, reload, setMessage }: { provider: Staff; week: WeekData; reload: () => void; setMessage: (message: string) => void }) {
  async function addRange(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget).entries());
    try {
      await api("/api/availability/ranges", { method: "POST", body: JSON.stringify({ ...data, providerId: provider.id, kind: "custom" }) });
      await reload();
      setMessage("自定义空闲时间已保存");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "保存失败");
    }
  }

  async function quick(date: string, kind: string) {
    try {
      await api("/api/availability/ranges", { method: "POST", body: JSON.stringify({ providerId: provider.id, date, kind }) });
      await reload();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "保存失败");
    }
  }

  return (
    <section className="panel split">
      <div>
        <h2>我的空闲时间</h2>
        <p className="muted">可选择整天、半天，也可以按自己的情况新增任意空闲时间段。</p>
        <div className="quick-grid">
          {week.dates.map((date) => (
            <div className="quick-card" key={date}>
              <strong>{date}</strong>
              <div>
                {quickRanges.map(([kind, label]) => <button key={kind} onClick={() => quick(date, kind)}>{label}</button>)}
              </div>
            </div>
          ))}
        </div>
      </div>
      <form className="side-form" onSubmit={addRange}>
        <h3>自定义空闲时间段</h3>
        <select name="date" required>{week.dates.map((date) => <option key={date}>{date}</option>)}</select>
        <input name="startTime" type="time" step={week.setting.intervalMinutes * 60} defaultValue={week.setting.dayStart} required />
        <input name="endTime" type="time" step={week.setting.intervalMinutes * 60} defaultValue={week.setting.dayEnd} required />
        <button>保存空闲时间</button>
      </form>
    </section>
  );
}

function AssignPanel({ week, providerId, setProviderId, reload, setMessage }: {
  week: WeekData;
  providerId: string;
  setProviderId: (id: string) => void;
  reload: () => void;
  setMessage: (message: string) => void;
}) {
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget).entries());
    try {
      await api("/api/assignments", { method: "POST", body: JSON.stringify(data) });
      (event.currentTarget as HTMLFormElement).reset();
      await reload();
      setMessage("派单已保存");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "派单失败");
    }
  }

  async function cancel(id: string) {
    try {
      await api(`/api/assignments/${id}`, { method: "DELETE" });
      await reload();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "删除失败");
    }
  }

  return (
    <section className="panel split">
      <form className="side-form" onSubmit={submit}>
        <h2>销售派单</h2>
        <select name="providerId" value={providerId} onChange={(event) => setProviderId(event.target.value)} required>
          {week.providers.map((provider) => <option value={provider.id} key={provider.id}>{provider.name} · {provider.providerType?.name}</option>)}
        </select>
        <select name="date" required>{week.dates.map((date) => <option key={date}>{date}</option>)}</select>
        <input name="startTime" type="time" step={week.setting.intervalMinutes * 60} defaultValue={week.setting.dayStart} required />
        <input name="endTime" type="time" step={week.setting.intervalMinutes * 60} defaultValue={week.timeSlots[0]?.endTime || week.setting.dayEnd} required />
        <input name="area" placeholder="区域" required />
        <input name="customerName" placeholder="客户姓名" required />
        <input name="customerPhone" placeholder="客户手机号" />
        <input name="serviceContent" placeholder="服务内容" required />
        <textarea name="notes" placeholder="备注" rows={3} />
        <button>确认派单</button>
      </form>
      <div>
        <h3>本周派单</h3>
        <div className="assignment-list">
          {week.assignments.map((item) => (
            <article key={item.id}>
              <strong>{item.date} {item.startTime}-{item.endTime}</strong>
              <span>{item.customerName} · {item.area} · {item.serviceContent}</span>
              <button onClick={() => cancel(item.id)}>删除</button>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

function AdminPanel({ setMessage, reloadWeek }: { setMessage: (message: string) => void; reloadWeek: () => void }) {
  const [data, setData] = useState<{ staff: Staff[]; users: User[]; providerTypes: ProviderType[] } | null>(null);
  const [setting, setSetting] = useState<WeekData["setting"] | null>(null);

  async function load() {
    const [staffData, settingData] = await Promise.all([
      api<{ staff: Staff[]; users: User[]; providerTypes: ProviderType[] }>("/api/admin/staff"),
      api<{ setting: WeekData["setting"] }>("/api/settings/schedule"),
    ]);
    setData(staffData);
    setSetting(settingData.setting);
  }

  useEffect(() => {
    load().catch((error) => setMessage(error.message));
  }, []);

  async function addType(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = Object.fromEntries(new FormData(event.currentTarget).entries());
    await api("/api/admin/provider-types", { method: "POST", body: JSON.stringify(form) });
    await load();
  }

  async function addStaff(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = Object.fromEntries(new FormData(event.currentTarget).entries());
    await api("/api/admin/staff", { method: "POST", body: JSON.stringify(form) });
    await load();
    reloadWeek();
  }

  async function saveSetting(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = Object.fromEntries(new FormData(event.currentTarget).entries());
    await api("/api/settings/schedule", {
      method: "PUT",
      body: JSON.stringify({ ...form, intervalMinutes: Number(form.intervalMinutes) }),
    });
    await load();
    reloadWeek();
    setMessage("排班设置已保存");
  }

  if (!data || !setting) return <section className="panel">加载主管后台...</section>;

  return (
    <section className="admin-grid">
      <form className="panel side-form" onSubmit={saveSetting}>
        <h2>排班设置</h2>
        <input name="dayStart" type="time" defaultValue={setting.dayStart} required />
        <input name="dayEnd" type="time" defaultValue={setting.dayEnd} required />
        <input name="intervalMinutes" type="number" min={15} step={15} defaultValue={setting.intervalMinutes} required />
        <button>保存设置</button>
      </form>
      <form className="panel side-form" onSubmit={addType}>
        <h2>服务人员类型</h2>
        <input name="name" placeholder="新增类型名称" required />
        <button>新增类型</button>
        <div className="chips">{data.providerTypes.map((type) => <span key={type.id}>{type.name}</span>)}</div>
      </form>
      <form className="panel side-form" onSubmit={addStaff}>
        <h2>新增/授权人员</h2>
        <input name="name" placeholder="姓名" required />
        <input name="phone" placeholder="手机号" required />
        <select name="role" required>
          <option value="advisor">销售顾问</option>
          <option value="provider">服务人员</option>
        </select>
        <select name="providerTypeId">
          <option value="">服务人员类型</option>
          {data.providerTypes.map((type) => <option value={type.id} key={type.id}>{type.name}</option>)}
        </select>
        <select name="userId">
          <option value="">不绑定账号</option>
          {data.users.map((user) => <option value={user.id} key={user.id}>{user.name} · {user.phone} · {roleLabels[user.role]}</option>)}
        </select>
        <button>保存人员</button>
      </form>
      <section className="panel">
        <h2>人员列表</h2>
        <div className="staff-list">
          {data.staff.map((staff) => (
            <article key={staff.id}>
              <strong>{staff.name}</strong>
              <span>{roleLabels[staff.role]} · {staff.phone} · {staff.providerType?.name || "无类型"}</span>
            </article>
          ))}
        </div>
      </section>
    </section>
  );
}
