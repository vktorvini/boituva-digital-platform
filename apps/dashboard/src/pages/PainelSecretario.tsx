import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  BellRing,
  Building2,
  CalendarClock,
  Check,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  Globe2,
  Landmark,
  MessageSquareText,
  RefreshCw,
  ShieldAlert,
  TrendingUp,
} from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { KpiCard } from "@/components/dashboard/KpiCard";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DataState } from "@/components/ui/DataState";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatCurrencyCompact } from "@/data/executiveModel";
import { fetchSecretarioSourceData } from "@/services/sourcePipelines";

function formatDateBr(iso: string | null | undefined): string {
  if (!iso) return "—";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso.slice(0, 10);
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(parsed);
}

function formatDateTimeBr(iso: string | null | undefined): string {
  if (!iso) return "—";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(parsed);
}

export default function PainelSecretario() {
  const [copiedKey, setCopiedKey] = useState<"matinal" | "semanal" | null>(null);

  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: ["painel", "secretario", "sources"],
    queryFn: fetchSecretarioSourceData,
  });

  const handleCopy = async (key: "matinal" | "semanal", text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      toast.success(
        key === "matinal"
          ? "Briefing Matinal copiado para a área de transferência."
          : "Fechamento Semanal copiado para a área de transferência.",
      );
      window.setTimeout(() => setCopiedKey(null), 2500);
    } catch {
      toast.error("Não foi possível copiar automaticamente. Selecione o texto manualmente.");
    }
  };

  const popMaisRecente = data?.ibge.populacao_serie.at(-1);
  const popFormatada = popMaisRecente?.populacao_estimada
    ? Number(popMaisRecente.populacao_estimada).toLocaleString("pt-BR")
    : "64.240";

  return (
    <AppLayout hideSecretariaFilter>
      <div className="space-y-6 pb-8">
        <section className="flex flex-col gap-4 border-b border-border/30 pb-5 md:flex-row md:items-end md:justify-between">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold tracking-tight text-foreground md:text-2xl">
                Painel do Secretário
              </h1>
              <Badge className="border-emerald-500/20 bg-emerald-500/10 text-[10px] font-bold uppercase tracking-wider text-emerald-700">
                Atualização Automática Diária
              </Badge>
            </div>
            <p className="text-sm text-muted-foreground">
              Inovação & Dados · Boituva/SP (IBGE {data?.codigo_ibge ?? "3507001"}) — Pulso diário,
              visão semanal e briefing pronto para despacho.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {data?.updated_at && (
              <span className="text-xs text-muted-foreground">
                Última coleta: <strong className="text-foreground">{formatDateTimeBr(data.updated_at)}</strong>
              </span>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void refetch()}
              disabled={isFetching}
              className="gap-2"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} />
              Recarregar dados
            </Button>
          </div>
        </section>

        <DataState isLoading={isLoading} isError={isError} isEmpty={!data}>
          {data && (
            <Tabs defaultValue="diario" className="space-y-6">
              <TabsList className="flex h-auto w-full justify-start gap-1 overflow-x-auto bg-muted/60 p-1 sm:w-fit">
                <TabsTrigger value="diario" className="gap-2 px-4 py-2 text-xs sm:text-sm">
                  <BellRing className="h-4 w-4 shrink-0" />
                  Pulso Diário
                </TabsTrigger>
                <TabsTrigger value="semanal" className="gap-2 px-4 py-2 text-xs sm:text-sm">
                  <TrendingUp className="h-4 w-4 shrink-0" />
                  Visão Semanal
                </TabsTrigger>
                <TabsTrigger value="briefing" className="gap-2 px-4 py-2 text-xs sm:text-sm">
                  <MessageSquareText className="h-4 w-4 shrink-0" />
                  Briefing WhatsApp / E-mail
                </TabsTrigger>
              </TabsList>

              {/* ABA 1: PULSO DIÁRIO */}
              <TabsContent value="diario" className="space-y-6">
                <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  <KpiCard
                    title="Compras PNCP (30d)"
                    value={String(data.pncp.total_processos)}
                    subtitle={`Estimado: ${formatCurrencyCompact(data.pncp.valor_total_estimado)}`}
                    status="normal"
                  />
                  <KpiCard
                    title={`Receitas TCE-SP (${data.tcesp.referencia})`}
                    value={formatCurrencyCompact(data.tcesp.total_receitas)}
                    subtitle={`${data.tcesp.qtd_receitas} lançamentos oficiais`}
                    status="normal"
                  />
                  <KpiCard
                    title={`Despesas TCE-SP (${data.tcesp.referencia})`}
                    value={formatCurrencyCompact(data.tcesp.total_despesas)}
                    subtitle={`${data.tcesp.qtd_despesas} lançamentos oficiais`}
                    trendPositive={false}
                  />
                  <KpiCard
                    title={`População IBGE (${popMaisRecente?.ano ?? "2026"})`}
                    value={popFormatada}
                    subtitle={`Região Imediata: ${data.ibge.regiao_imediata}`}
                  />
                </section>

                <section className="grid grid-cols-1 gap-6 lg:grid-cols-3">
                  <Card className="border-border/60 lg:col-span-2">
                    <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <CardTitle className="flex items-center gap-2 text-base md:text-lg">
                          <Building2 className="h-4 w-4 text-primary" />
                          Radar de Contratações em Boituva (PNCP)
                        </CardTitle>
                        <CardDescription>
                          Últimos {data.pncp.periodo_dias} dias — Pregão, Dispensa, Inexigibilidade e Concorrência
                        </CardDescription>
                      </div>
                      <Badge variant="outline" className="w-fit shrink-0 text-xs">
                        {data.pncp.itens.length} exibidos
                      </Badge>
                    </CardHeader>
                    <CardContent>
                      <div
                        role="region"
                        aria-label="Tabela de contratações recentes de Boituva no PNCP"
                        tabIndex={0}
                        className="max-h-[420px] overflow-auto rounded-lg border border-border/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <table className="w-full min-w-[720px] border-separate border-spacing-0 text-sm">
                          <thead className="sticky top-0 z-10 bg-muted/95 backdrop-blur-sm">
                            <tr className="text-left text-xs uppercase tracking-wider text-muted-foreground">
                              <th scope="col" className="border-b border-border px-3 py-3 font-semibold">
                                Modalidade
                              </th>
                              <th scope="col" className="border-b border-border px-3 py-3 font-semibold">
                                Objeto da Compra
                              </th>
                              <th scope="col" className="border-b border-border px-3 py-3 font-semibold">
                                Publicação
                              </th>
                              <th scope="col" className="border-b border-border px-3 py-3 text-right font-semibold">
                                Valor Est.
                              </th>
                              <th scope="col" className="border-b border-border px-3 py-3 font-semibold">
                                Situação
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            {data.pncp.itens.map((item, idx) => (
                              <tr
                                key={`${item.numero_controle ?? idx}-${idx}`}
                                className="transition-colors hover:bg-muted/30"
                              >
                                <td className="whitespace-nowrap border-b border-border/40 px-3 py-2.5 font-medium text-foreground">
                                  {item.modalidade}
                                </td>
                                <td
                                  className="max-w-[340px] truncate border-b border-border/40 px-3 py-2.5 text-muted-foreground"
                                  title={item.objeto ?? ""}
                                >
                                  {item.objeto ?? "Sem descrição"}
                                </td>
                                <td className="whitespace-nowrap border-b border-border/40 px-3 py-2.5 text-muted-foreground">
                                  {formatDateBr(item.data_publicacao)}
                                </td>
                                <td className="whitespace-nowrap border-b border-border/40 px-3 py-2.5 text-right font-medium text-foreground">
                                  {item.valor_estimado != null
                                    ? formatCurrencyCompact(item.valor_estimado)
                                    : "—"}
                                </td>
                                <td className="whitespace-nowrap border-b border-border/40 px-3 py-2.5">
                                  <Badge variant="secondary" className="text-[11px]">
                                    {item.situacao ?? "Publicado"}
                                  </Badge>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </CardContent>
                  </Card>

                  <Card className="border-border/60">
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2 text-base md:text-lg">
                        <ShieldAlert className="h-4 w-4 text-amber-500" />
                        Sistemas Internos (Próxima Integração)
                      </CardTitle>
                      <CardDescription>
                        Blocos preparados para conectar com TI/fornecedores locais
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      <div className="rounded-xl border border-border/50 bg-muted/20 p-3.5">
                        <div className="mb-1 flex items-center justify-between gap-2">
                          <span className="text-xs font-bold uppercase tracking-wider text-foreground">
                            1Doc (Ouvidoria & e-SIC)
                          </span>
                          <Badge variant="outline" className="text-[10px]">
                            Aguardando API/CSV
                          </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          Monitoramento diário de novos chamados, SLAs vencendo em 48h, taxa de
                          reabertura e top 3 bairros com pico.
                        </p>
                      </div>

                      <div className="rounded-xl border border-border/50 bg-muted/20 p-3.5">
                        <div className="mb-1 flex items-center justify-between gap-2">
                          <span className="text-xs font-bold uppercase tracking-wider text-foreground">
                            MITRA Online & Sala do Empreendedor
                          </span>
                          <Badge variant="outline" className="text-[10px]">
                            Aguardando API/CSV
                          </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          Tempo médio de liberação de alvarás, viabilidade (Empresa Fácil) e taxa de
                          digitalização vs. atendimento presencial.
                        </p>
                      </div>

                      <div className="rounded-xl border border-border/50 bg-muted/20 p-3.5">
                        <div className="mb-1 flex items-center justify-between gap-2">
                          <span className="text-xs font-bold uppercase tracking-wider text-foreground">
                            Diário Oficial de Boituva
                          </span>
                          <a
                            href="https://www.boituva.sp.gov.br/diario-oficial"
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline"
                          >
                            Abrir DOM
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          Filtro diário por palavras-chave da secretaria, contratos e portarias.
                        </p>
                      </div>
                    </CardContent>
                  </Card>
                </section>
              </TabsContent>

              {/* ABA 2: VISÃO SEMANAL */}
              <TabsContent value="semanal" className="space-y-6">
                <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
                  <Card>
                    <CardHeader className="pb-2">
                      <CardDescription className="flex items-center gap-2">
                        <Landmark className="h-4 w-4 text-primary" />
                        Siconfi / Tesouro Nacional
                      </CardDescription>
                      <CardTitle className="text-2xl">
                        {data.siconfi.total_linhas} linhas RREO
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      <p className="text-xs text-muted-foreground">
                        Exercício {data.siconfi.exercicio} · Bimestre {data.siconfi.bimestre} (Anexo 01)
                      </p>
                    </CardContent>
                  </Card>

                  <Card>
                    <CardHeader className="pb-2">
                      <CardDescription className="flex items-center gap-2">
                        <Globe2 className="h-4 w-4 text-primary" />
                        Série Populacional IBGE
                      </CardDescription>
                      <CardTitle className="text-2xl">{popFormatada} hab.</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <div className="flex flex-wrap gap-2">
                        {data.ibge.populacao_serie.map((p) => (
                          <Badge key={p.ano} variant="secondary" className="text-xs">
                            {p.ano}: {Number(p.populacao_estimada).toLocaleString("pt-BR")}
                          </Badge>
                        ))}
                      </div>
                    </CardContent>
                  </Card>

                  <Card>
                    <CardHeader className="pb-2">
                      <CardDescription className="flex items-center gap-2">
                        <CalendarClock className="h-4 w-4 text-primary" />
                        Rotina Automática (GitHub Actions)
                      </CardDescription>
                      <CardTitle className="text-2xl">07h00 BRT</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <p className="text-xs text-muted-foreground">
                        Workflow diário coleta PNCP, TCE-SP, Siconfi e IBGE automaticamente sem
                        intervenção manual.
                      </p>
                    </CardContent>
                  </Card>
                </section>

                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-base md:text-lg">
                      <FileSpreadsheet className="h-4 w-4 text-primary" />
                      Indicadores Estratégicos Recomendados para Fechamento de Sexta-feira
                    </CardTitle>
                    <CardDescription>
                      Estrutura sugerida para prestação de contas semanal ao Secretário e ao Prefeito
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <div className="rounded-xl border border-border/50 p-4">
                      <h3 className="mb-1 text-sm font-semibold text-foreground">
                        1. Saldo da Fila e Tempo Médio (1Doc)
                      </h3>
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        Comparar protocolos entrantes vs. resolvidos nos últimos 7 dias e manter o
                        snapshot diário para medir queda de passivo por secretaria e bairro.
                      </p>
                    </div>
                    <div className="rounded-xl border border-border/50 p-4">
                      <h3 className="mb-1 text-sm font-semibold text-foreground">
                        2. ROI da Inovação (Digitalização & Economia)
                      </h3>
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        Medir % de serviços digitais (1Doc/MITRA) vs. balcão presencial e estimar
                        horas-servidor economizadas com automações.
                      </p>
                    </div>
                    <div className="rounded-xl border border-border/50 p-4">
                      <h3 className="mb-1 text-sm font-semibold text-foreground">
                        3. Emprego e Empresas (PAT + Novo CAGED + VRE)
                      </h3>
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        Acompanhar vagas semanais do PAT, agilidade de alvarás na Sala do
                        Empreendedor e saldo mensal do CAGED nos setores industrial e logístico.
                      </p>
                    </div>
                    <div className="rounded-xl border border-border/50 p-4">
                      <h3 className="mb-1 text-sm font-semibold text-foreground">
                        4. Radar de Editais e Convênios
                      </h3>
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        Monitorar prazos de captação estadual/federal (Desenvolve SP, Finep,
                        turismo/MIT) e vencimentos de contratos no PNCP.
                      </p>
                    </div>
                  </CardContent>
                </Card>
              </TabsContent>

              {/* ABA 3: BRIEFING WHATSAPP / E-MAIL */}
              <TabsContent value="briefing" className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <Card className="flex flex-col border-border/60">
                  <CardHeader className="flex flex-row items-start justify-between gap-4">
                    <div>
                      <CardTitle className="text-base md:text-lg">Briefing Matinal (Diário)</CardTitle>
                      <CardDescription>
                        Pronto para copiar e enviar às 07h45 no WhatsApp ou E-mail
                      </CardDescription>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      className="shrink-0 gap-2"
                      onClick={() => void handleCopy("matinal", data.briefings.matinal)}
                    >
                      {copiedKey === "matinal" ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                          Copiado
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          Copiar
                        </>
                      )}
                    </Button>
                  </CardHeader>
                  <CardContent className="flex-1">
                    <pre className="whitespace-pre-wrap rounded-xl border border-border/50 bg-muted/30 p-4 font-sans text-xs leading-relaxed text-foreground">
                      {data.briefings.matinal}
                    </pre>
                  </CardContent>
                </Card>

                <Card className="flex flex-col border-border/60">
                  <CardHeader className="flex flex-row items-start justify-between gap-4">
                    <div>
                      <CardTitle className="text-base md:text-lg">Fechamento da Semana (Sexta)</CardTitle>
                      <CardDescription>
                        Resumo tático e estratégico com dados consolidados de Boituva
                      </CardDescription>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      className="shrink-0 gap-2"
                      onClick={() => void handleCopy("semanal", data.briefings.semanal)}
                    >
                      {copiedKey === "semanal" ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                          Copiado
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          Copiar
                        </>
                      )}
                    </Button>
                  </CardHeader>
                  <CardContent className="flex-1">
                    <pre className="whitespace-pre-wrap rounded-xl border border-border/50 bg-muted/30 p-4 font-sans text-xs leading-relaxed text-foreground">
                      {data.briefings.semanal}
                    </pre>
                  </CardContent>
                </Card>
              </TabsContent>
            </Tabs>
          )}
        </DataState>
      </div>
    </AppLayout>
  );
}
