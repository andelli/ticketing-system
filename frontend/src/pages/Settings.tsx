import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Building2,
  Check,
  Hash,
  Loader2,
  Save,
  Settings2,
  Tag,
  Timer,
  Users,
  Webhook,
} from 'lucide-react';
import { toast } from 'sonner';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { api } from '@/lib/api';
import { UsersPanel } from '@/components/settings/UsersPanel';
import { CategoriesPanel } from '@/components/settings/CategoriesPanel';
import { useCategories } from '@/hooks/useCategories';
import { DEFAULT_ORG_NAME, DEFAULT_DIVISIONS, DEFAULT_ROLE_LABELS } from '@/hooks/useOrgName';
import type { Category, Priority, SettingsResponse, SlaTarget } from '@/lib/types';

const TOKENS = ['{CAT}', '{YYYY}', '{YY}', '{MM}', '{DD}', '{SEQ:4}'];

function previewId(format: string, category: Category) {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return format.replace(/\{(CAT|YYYY|YY|MM|DD|SEQ)(?::(\d+))?\}/g, (_m, token: string, width?: string) => {
    switch (token) {
      case 'CAT':
        return category;
      case 'YYYY':
        return String(d.getFullYear());
      case 'YY':
        return String(d.getFullYear()).slice(-2);
      case 'MM':
        return pad(d.getMonth() + 1);
      case 'DD':
        return pad(d.getDate());
      case 'SEQ':
        return '1'.padStart(width ? Number(width) : 1, '0');
      default:
        return _m;
    }
  });
}

const PRIORITIES: Priority[] = ['P1', 'P2', 'P3', 'P4'];

function parseDivisions(raw?: string): string[] {
  try {
    const arr = JSON.parse(raw || '[]');
    return Array.isArray(arr) && arr.length ? arr.filter((x): x is string => typeof x === 'string') : DEFAULT_DIVISIONS;
  } catch {
    return DEFAULT_DIVISIONS;
  }
}

function parseRoleLabels(raw?: string): { ENGINEER: string; MANAGER: string } {
  try {
    const obj = JSON.parse(raw || '{}') as Record<string, unknown>;
    return {
      ENGINEER: typeof obj.ENGINEER === 'string' ? obj.ENGINEER : DEFAULT_ROLE_LABELS.ENGINEER,
      MANAGER: typeof obj.MANAGER === 'string' ? obj.MANAGER : DEFAULT_ROLE_LABELS.MANAGER,
    };
  } catch {
    return { ...DEFAULT_ROLE_LABELS };
  }
}

export function SettingsPage() {
  const queryClient = useQueryClient();
  const { data: categoryData } = useCategories();
  const categoryCodes = (categoryData?.categories ?? []).map((c) => c.code);

  const [format, setFormat] = useState('NOC-{CAT}-{YYYY}{MM}-{SEQ:4}');
  const [previewCat, setPreviewCat] = useState<Category>('INC');
  const [savingFormat, setSavingFormat] = useState(false);
  const [sla, setSla] = useState<Record<Priority, SlaTarget> | null>(null);
  const [savingSla, setSavingSla] = useState(false);
  const [webhook, setWebhook] = useState('');
  const [savingWebhook, setSavingWebhook] = useState(false);
  const [orgName, setOrgName] = useState(DEFAULT_ORG_NAME);
  const [savingOrg, setSavingOrg] = useState(false);
  const [divisionsText, setDivisionsText] = useState(DEFAULT_DIVISIONS.join('\n'));
  const [roleEngineer, setRoleEngineer] = useState(DEFAULT_ROLE_LABELS.ENGINEER);
  const [roleManager, setRoleManager] = useState(DEFAULT_ROLE_LABELS.MANAGER);
  const [savingRoles, setSavingRoles] = useState(false);

  useEffect(() => {
    if (categoryCodes.length > 0 && !categoryCodes.includes(previewCat)) {
      setPreviewCat(categoryCodes[0]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [categoryData, previewCat]);

  const { data, isLoading } = useQuery({
    queryKey: ['settings'],
    queryFn: () => api.get<SettingsResponse>('/api/settings'),
  });

  useEffect(() => {
    if (data) {
      setFormat(data.settings.ticket_id_format || data.defaultTicketIdFormat);
      setSla(data.slaTargets);
      setWebhook(data.settings.webhook_url || '');
      setOrgName(data.settings.org_name || DEFAULT_ORG_NAME);
      setDivisionsText(parseDivisions(data.settings.divisions).join('\n'));
      const labels = parseRoleLabels(data.settings.role_labels);
      setRoleEngineer(labels.ENGINEER);
      setRoleManager(labels.MANAGER);
    }
  }, [data]);

  const formatErrors: string[] = [];
  if (!format.includes('{CAT}')) formatErrors.push('Format must include {CAT}');
  if (!format.includes('{SEQ')) formatErrors.push('Format must include {SEQ:N}');
  const tokensValid = (format.match(/\{[^}]*\}/g) || []).every((t) => /^\{(CAT|YYYY|YY|MM|DD|SEQ(:\d+)?)\}$/.test(t));
  if (!tokensValid) formatErrors.push('Unknown token found');

  const saveFormat = async () => {
    if (formatErrors.length) {
      toast.error(formatErrors[0]);
      return;
    }
    setSavingFormat(true);
    try {
      await api.put('/api/settings', { settings: { ticket_id_format: format } });
      toast.success('Ticket ID format saved');
      queryClient.invalidateQueries({ queryKey: ['settings'] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save format');
    } finally {
      setSavingFormat(false);
    }
  };

  const saveSla = async () => {
    if (!sla) return;
    setSavingSla(true);
    try {
      await api.put('/api/settings/sla', sla);
      toast.success('SLA targets updated');
      queryClient.invalidateQueries({ queryKey: ['settings'] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save SLA targets');
    } finally {
      setSavingSla(false);
    }
  };

  const saveWebhook = async () => {
    setSavingWebhook(true);
    try {
      await api.put('/api/settings', { settings: { webhook_url: webhook.trim() } });
      toast.success('Webhook saved');
      queryClient.invalidateQueries({ queryKey: ['settings'] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save webhook');
    } finally {
      setSavingWebhook(false);
    }
  };

  const saveOrg = async () => {
    const value = orgName.trim();
    if (!value) {
      toast.error('Organization name is required');
      return;
    }
    setSavingOrg(true);
    try {
      await api.put('/api/settings', { settings: { org_name: value } });
      toast.success('Organization name saved');
      queryClient.invalidateQueries({ queryKey: ['settings'] });
      queryClient.invalidateQueries({ queryKey: ['org-name'] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save organization name');
    } finally {
      setSavingOrg(false);
    }
  };

  const saveRoles = async () => {
    const divisions = divisionsText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    if (divisions.length === 0) {
      toast.error('Add at least one division');
      return;
    }
    if (!roleEngineer.trim() || !roleManager.trim()) {
      toast.error('Role labels are required');
      return;
    }
    setSavingRoles(true);
    try {
      await api.put('/api/settings', {
        settings: {
          divisions: JSON.stringify(divisions),
          role_labels: JSON.stringify({ ENGINEER: roleEngineer.trim(), MANAGER: roleManager.trim() }),
        },
      });
      toast.success('Roles & divisions saved');
      queryClient.invalidateQueries({ queryKey: ['settings'] });
      queryClient.invalidateQueries({ queryKey: ['org-name'] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save roles & divisions');
    } finally {
      setSavingRoles(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading settings…
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto scrollbar-thin">
      <div className="mx-auto max-w-5xl space-y-4 p-4">
        <div>
          <h1 className="flex items-center gap-2 text-base font-semibold">
            <Settings2 className="h-4 w-4 text-primary" /> System Settings
          </h1>
          <p className="text-[11px] text-muted-foreground">Configure the organization name, ticket ID format, SLA targets, categories, users, and webhook alerts.</p>
        </div>

        <Tabs defaultValue="format">
          <TabsList className="w-full justify-start overflow-x-auto sm:w-auto">
            <TabsTrigger value="organization"><Building2 className="mr-1 h-3 w-3" /> Organization</TabsTrigger>
            <TabsTrigger value="roles"><Users className="mr-1 h-3 w-3" /> Roles &amp; Divisions</TabsTrigger>
            <TabsTrigger value="format"><Hash className="mr-1 h-3 w-3" /> Ticket ID</TabsTrigger>
            <TabsTrigger value="sla"><Timer className="mr-1 h-3 w-3" /> SLA Targets</TabsTrigger>
            <TabsTrigger value="categories"><Tag className="mr-1 h-3 w-3" /> Categories</TabsTrigger>
            <TabsTrigger value="users"><Users className="mr-1 h-3 w-3" /> Users &amp; Roles</TabsTrigger>
            <TabsTrigger value="webhook"><Webhook className="mr-1 h-3 w-3" /> Webhook</TabsTrigger>
          </TabsList>

          <TabsContent value="organization">
            <Card>
              <CardHeader>
                <CardTitle>Organization Name</CardTitle>
                <CardDescription>Shown in the sidebar, portal header, and browser tab. Keep it short so it fits the sidebar.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="grid gap-1.5">
                  <Label>Application / Organization Name</Label>
                  <Input
                    value={orgName}
                    onChange={(e) => setOrgName(e.target.value)}
                    placeholder="TAC RapidNet"
                  />
                  <p className="text-[11px] text-muted-foreground">Tip: use a short name (e.g. "TAC RapidNet") for the sidebar.</p>
                </div>
                <div className="flex justify-end">
                  <Button size="sm" onClick={() => void saveOrg()} disabled={savingOrg}>
                    {savingOrg ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />} Save Name
                  </Button>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="roles">
            <Card>
              <CardHeader>
                <CardTitle>Roles &amp; Divisions</CardTitle>
                <CardDescription>
                  The two access levels stay fixed to MANAGER and ENGINEER — customize their display labels and the
                  division options here. Per-user role names (titles) are set in Users &amp; Roles.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="grid gap-1.5">
                    <Label>ENGINEER permission label</Label>
                    <Input
                      value={roleEngineer}
                      onChange={(e) => setRoleEngineer(e.target.value)}
                      placeholder="ENGINEER · NOC Staff"
                    />
                  </div>
                  <div className="grid gap-1.5">
                    <Label>MANAGER permission label</Label>
                    <Input
                      value={roleManager}
                      onChange={(e) => setRoleManager(e.target.value)}
                      placeholder="MANAGER · IP Core Lead"
                    />
                  </div>
                </div>
                <div className="grid gap-1.5">
                  <Label>Divisions (one per line)</Label>
                  <Textarea
                    value={divisionsText}
                    onChange={(e) => setDivisionsText(e.target.value)}
                    rows={6}
                    className="font-mono text-xs"
                  />
                  <p className="text-[11px] text-muted-foreground">
                    Used in the Users &amp; Roles division dropdown and the public ISR request form. Order follows the line order.
                  </p>
                </div>
                <div className="flex justify-end">
                  <Button size="sm" onClick={() => void saveRoles()} disabled={savingRoles}>
                    {savingRoles ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />} Save Roles &amp; Divisions
                  </Button>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="format">
            <Card>
              <CardHeader>
                <CardTitle>Custom Ticket ID Format</CardTitle>
                <CardDescription>Use dynamic tokens. The SEQ counter is atomic and collision-free in PostgreSQL.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="grid gap-1.5">
                  <Label>Format Pattern</Label>
                  <Input className="font-mono" value={format} onChange={(e) => setFormat(e.target.value)} />
                </div>
                <div className="flex flex-wrap gap-1">
                  {TOKENS.map((t) => (
                    <button
                      key={t}
                      onClick={() => setFormat((f) => f + t)}
                      className="rounded border border-border bg-background px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground hover:text-foreground"
                    >
                      {t}
                    </button>
                  ))}
                </div>
                <div className="grid gap-1.5">
                  <Label>Live Preview</Label>
                  <div className="flex items-center gap-2">
                    <Select value={previewCat} onValueChange={(v) => setPreviewCat(v as Category)}>
                      <SelectTrigger className="h-11 w-[110px] text-sm"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {categoryCodes.map((c) => (
                          <SelectItem key={c} value={c}>{c}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <code className="flex-1 rounded border border-border bg-background px-3 py-2 font-mono text-sm text-primary">
                      {formatErrors.length ? previewId(data?.defaultTicketIdFormat || 'NOC-{CAT}-{YYYY}{MM}-{SEQ:4}', previewCat) : previewId(format, previewCat)}
                    </code>
                  </div>
                  {formatErrors.length > 0 && <p className="text-[11px] text-red-600 dark:text-red-400">{formatErrors.join(' · ')}</p>}
                </div>
                <div className="flex justify-end">
                  <Button size="sm" onClick={() => void saveFormat()} disabled={savingFormat}>
                    {savingFormat ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />} Save Format
                  </Button>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="sla">
            <Card>
              <CardHeader>
                <CardTitle>SLA Targets by Priority</CardTitle>
                <CardDescription>MTTA = first acknowledgement time · Target = active MTTR (excluding pending).</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                {sla && (
                  <>
                    <div className="grid grid-cols-[80px_1fr_1fr] gap-2 text-[10px] uppercase tracking-wide text-muted-foreground">
                      <span>Priority</span>
                      <span>MTTA (minutes)</span>
                      <span>Target MTTR (minutes)</span>
                    </div>
                    {PRIORITIES.map((p) => (
                      <div key={p} className="grid grid-cols-[80px_1fr_1fr] items-center gap-2">
                        <Badge variant={p === 'P1' ? 'destructive' : p === 'P2' ? 'warning' : p === 'P3' ? 'info' : 'muted'} className="w-fit font-mono">
                          {p}
                        </Badge>
                        <Input
                          type="number"
                          value={sla[p].mttaMinutes}
                          onChange={(e) => setSla({ ...sla, [p]: { ...sla[p], mttaMinutes: Number(e.target.value) } })}
                          className="h-11 text-sm"
                        />
                        <Input
                          type="number"
                          value={sla[p].targetMinutes}
                          onChange={(e) => setSla({ ...sla, [p]: { ...sla[p], targetMinutes: Number(e.target.value) } })}
                          className="h-11 text-sm"
                        />
                      </div>
                    ))}
                    <div className="flex justify-end pt-2">
                      <Button size="sm" onClick={() => void saveSla()} disabled={savingSla}>
                        {savingSla ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />} Save SLA
                      </Button>
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="webhook">
            <Card>
              <CardHeader>
                <CardTitle>Webhook Alerts (Telegram / Slack)</CardTitle>
                <CardDescription>
                  Payload JSON is sent on: P1/P2 creation, external ISR, and 15-minute SLA warning.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="grid gap-1.5">
                  <Label>Webhook URL</Label>
                  <Input
                    className="font-mono"
                    value={webhook}
                    onChange={(e) => setWebhook(e.target.value)}
                    placeholder="https://api.telegram.org/bot<token>/sendMessage?chat_id=..."
                  />
                </div>
                <div className="flex flex-wrap gap-1 text-[10px] text-muted-foreground">
                  <Badge variant="outline">ticket.created.p1p2</Badge>
                  <Badge variant="outline">ticket.created.external_isr</Badge>
                  <Badge variant="outline">sla.breach_warning</Badge>
                  <Badge variant="outline">ticket.reopened</Badge>
                </div>
                <div className="flex justify-end">
                  <Button size="sm" onClick={() => void saveWebhook()} disabled={savingWebhook}>
                    {savingWebhook ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />} Save Webhook
                  </Button>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="categories">
            <CategoriesPanel />
          </TabsContent>

          <TabsContent value="users">
            <UsersPanel />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
