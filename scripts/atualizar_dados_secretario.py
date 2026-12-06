"""Atualizador automático de dados públicos externos de Boituva/SP (IBGE 3507001).

Alimenta `apps/dashboard/public/data/sources/secretario.json` (usado pelo
Painel do Secretário) e enriquece `siconfi.json` quando houver dados novos.
Usa apenas a biblioteca padrão do Python para rodar rápido no GitHub Actions.
"""

from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
import json
from pathlib import Path
from typing import Any
from urllib import error, parse, request

ROOT_DIR = Path(__file__).resolve().parent.parent
SOURCES_DIR = ROOT_DIR / "apps" / "dashboard" / "public" / "data" / "sources"

CODIGO_IBGE = "3507001"
MUNICIPIO_SLUG = "boituva"
TIMEOUT_SEGUNDOS = 45
HEADERS = {
    "Accept": "application/json",
    "User-Agent": "Boituva-Digital-Platform/1.0",
}

MODALIDADES_PNCP = {
    6: "Pregão Eletrônico",
    8: "Dispensa de Licitação",
    9: "Inexigibilidade",
    4: "Concorrência Eletrônica",
}


def _get_json(
    url: str,
    params: dict[str, Any] | None = None,
    *,
    allow_not_found: bool = False,
) -> Any:
    full_url = f"{url}?{parse.urlencode(params)}" if params else url
    req = request.Request(full_url, headers=HEADERS, method="GET")
    try:
        with request.urlopen(req, timeout=TIMEOUT_SEGUNDOS) as resp:
            if resp.status == 204:
                return None
            raw = resp.read().decode("utf-8")
            return json.loads(raw) if raw.strip() else None
    except error.HTTPError as exc:
        if allow_not_found and exc.code in (204, 404):
            return None
        raise RuntimeError(f"HTTP {exc.code} em {full_url}") from exc
    except (error.URLError, TimeoutError, json.JSONDecodeError) as exc:
        raise RuntimeError(f"Falha em {full_url}: {exc}") from exc


def _parse_valor_br(valor: Any) -> float:
    if valor is None:
        return 0.0
    if isinstance(valor, (int, float)):
        return float(valor)
    texto = str(valor).strip().replace(".", "").replace(",", ".")
    try:
        return float(texto)
    except ValueError:
        return 0.0


def _fmt_brl(valor: float) -> str:
    return f"R$ {valor:,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")


def coletar_pncp(dias: int = 30) -> dict[str, Any]:
    hoje = date.today()
    inicio = hoje - timedelta(days=dias)
    url = "https://pncp.gov.br/api/consulta/v1/contratacoes/publicacao"
    itens: list[dict[str, Any]] = []
    erros: list[str] = []

    for cod, nome in MODALIDADES_PNCP.items():
        try:
            payload = _get_json(
                url,
                params={
                    "dataInicial": inicio.strftime("%Y%m%d"),
                    "dataFinal": hoje.strftime("%Y%m%d"),
                    "codigoModalidadeContratacao": cod,
                    "codigoMunicipioIbge": CODIGO_IBGE,
                    "pagina": 1,
                },
                allow_not_found=True,
            )
            for row in (payload or {}).get("data") or []:
                itens.append(
                    {
                        "numero_controle": row.get("numeroControlePNCP"),
                        "modalidade": nome,
                        "objeto": row.get("objetoCompra"),
                        "valor_estimado": row.get("valorTotalEstimado"),
                        "data_publicacao": row.get("dataPublicacaoPncp"),
                        "data_encerramento": row.get("dataEncerramentoProposta"),
                        "situacao": row.get("situacaoCompraNome"),
                        "orgao": (row.get("orgaoEntidade") or {}).get("razaoSocial"),
                        "link": row.get("linkSistemaOrigem") or None,
                    }
                )
        except RuntimeError as exc:
            erros.append(f"{nome}: {exc}")

    itens.sort(key=lambda x: x.get("data_publicacao") or "", reverse=True)
    valor_total = sum(float(i.get("valor_estimado") or 0) for i in itens)
    return {
        "periodo_dias": dias,
        "total_processos": len(itens),
        "valor_total_estimado": round(valor_total, 2),
        "erros": erros,
        "itens": itens[:25],
    }


def _mes_anterior(ano: int, mes: int, passos: int) -> tuple[int, int]:
    for _ in range(passos):
        if mes == 1:
            ano, mes = ano - 1, 12
        else:
            mes -= 1
    return ano, mes


def coletar_tcesp() -> dict[str, Any]:
    hoje = date.today()
    candidatos = [_mes_anterior(hoje.year, hoje.month, i) for i in (1, 2, 3)]
    erros: list[str] = []
    despesas: list[dict[str, Any]] = []
    receitas: list[dict[str, Any]] = []
    ano_ref, mes_ref = candidatos[0]

    for ano, mes in candidatos:
        ano_ref, mes_ref = ano, mes
        try:
            d = _get_json(
                f"https://transparencia.tce.sp.gov.br/api/json/despesas/{MUNICIPIO_SLUG}/{ano}/{mes}",
                allow_not_found=True,
            )
            despesas = d if isinstance(d, list) else []
        except RuntimeError as exc:
            erros.append(f"Despesas {ano}/{mes}: {exc}")

        try:
            r = _get_json(
                f"https://transparencia.tce.sp.gov.br/api/json/receitas/{MUNICIPIO_SLUG}/{ano}/{mes}",
                allow_not_found=True,
            )
            receitas = r if isinstance(r, list) else []
        except RuntimeError as exc:
            erros.append(f"Receitas {ano}/{mes}: {exc}")

        if despesas or receitas:
            break

    total_despesas = sum(
        _parse_valor_br(d.get("vl_despesa") or d.get("valor")) for d in despesas
    )
    total_receitas = sum(
        _parse_valor_br(r.get("vl_arrecadacao") or r.get("valor")) for r in receitas
    )

    return {
        "referencia": f"{mes_ref:02d}/{ano_ref}",
        "ano": ano_ref,
        "mes": mes_ref,
        "qtd_despesas": len(despesas),
        "qtd_receitas": len(receitas),
        "total_despesas": round(total_despesas, 2),
        "total_receitas": round(total_receitas, 2),
        "erros": erros,
    }


def coletar_siconfi() -> dict[str, Any]:
    ano = date.today().year - 1
    erros: list[str] = []
    itens: list[dict[str, Any]] = []
    try:
        payload = _get_json(
            "https://apidatalake.tesouro.gov.br/ords/siconfi/tt/rreo",
            params={
                "an_exercicio": ano,
                "nr_periodo": 1,
                "co_tipo_demonstrativo": "RREO",
                "no_anexo": "RREO-Anexo 01",
                "id_ente": CODIGO_IBGE,
            },
            allow_not_found=True,
        )
        itens = (payload or {}).get("items") or []
    except RuntimeError as exc:
        erros.append(str(exc))

    return {
        "exercicio": ano,
        "bimestre": 1,
        "total_linhas": len(itens),
        "erros": erros,
        "amostra": itens[:30],
    }


def coletar_ibge() -> dict[str, Any]:
    erros: list[str] = []
    serie: list[dict[str, str]] = []
    regiao_imediata = "Sorocaba"

    try:
        loc = _get_json(
            f"https://servicodados.ibge.gov.br/api/v1/localidades/municipios/{CODIGO_IBGE}"
        )
        if isinstance(loc, dict):
            regiao_imediata = (loc.get("regiao-imediata") or {}).get("nome", regiao_imediata)
    except RuntimeError as exc:
        erros.append(f"Localidades: {exc}")

    try:
        bruto = _get_json(
            f"https://apisidra.ibge.gov.br/values/t/6579/n6/{CODIGO_IBGE}/v/9324/p/last%203"
        )
        if isinstance(bruto, list) and len(bruto) > 1:
            for row in bruto[1:]:
                serie.append(
                    {
                        "ano": row.get("D3N", ""),
                        "populacao_estimada": row.get("V", ""),
                    }
                )
    except RuntimeError as exc:
        erros.append(f"SIDRA: {exc}")

    return {
        "codigo_ibge": CODIGO_IBGE,
        "municipio": "Boituva",
        "regiao_imediata": regiao_imediata,
        "populacao_serie": serie,
        "erros": erros,
    }


def montar_briefings(
    pncp: dict[str, Any],
    tcesp: dict[str, Any],
    siconfi: dict[str, Any],
    ibge: dict[str, Any],
) -> dict[str, str]:
    hoje_str = date.today().strftime("%d/%m/%Y")
    top_pncp = pncp.get("itens", [])[:3]
    linhas_pncp = (
        "\n".join(
            f"  - [{i['modalidade']}] {(i.get('objeto') or 'Sem descrição')[:95]}"
            for i in top_pncp
        )
        if top_pncp
        else "  - Nenhuma publicação nova no PNCP nos últimos 30 dias."
    )
    pop_serie = ibge.get("populacao_serie") or []
    ultimo_pop = pop_serie[-1] if pop_serie else {"ano": "-", "populacao_estimada": "-"}

    matinal = (
        f"*BOM DIA, SECRETÁRIO — PULSO DIÁRIO DE BOITUVA ({hoje_str})*\n\n"
        "*1. OUVIDORIA & PROTOCOLOS (1Doc — integração interna)*\n"
        "• Novos chamados (24h): [XX] (média 30d: [YY])\n"
        "• Alertas de SLA / e-SIC (vencendo em 48h): [X]\n"
        "• Top 3 bairros/assuntos hoje: [Bairro A], [Bairro B], [Bairro C]\n\n"
        "*2. COMPRAS & CONTRATAÇÕES (PNCP — Boituva)*\n"
        f"• Processos monitorados (30d): {pncp['total_processos']} "
        f"(Total estimado: {_fmt_brl(pncp['valor_total_estimado'])})\n"
        f"{linhas_pncp}\n\n"
        f"*3. TRANSPARÊNCIA FISCAL (TCE-SP — Ref. {tcesp['referencia']})*\n"
        f"• Receitas registradas: {_fmt_brl(tcesp['total_receitas'])} ({tcesp['qtd_receitas']} lançamentos)\n"
        f"• Despesas registradas: {_fmt_brl(tcesp['total_despesas'])} ({tcesp['qtd_despesas']} lançamentos)\n\n"
        "*4. DECISÕES / DESTAQUES DO DIA*\n"
        "• [Inserir 1 ou 2 pontos que dependem de despacho hoje]"
    )

    semanal = (
        f"*FECHAMENTO DA SEMANA — INOVAÇÃO & DADOS BOITUVA ({hoje_str})*\n\n"
        "*1. BALANÇO OPERACIONAL (7 dias — 1Doc / MITRA)*\n"
        "• Protocolos: [Entrantes] novos vs. [Resolvidos] concluídos\n"
        "• Taxa de digitalização vs. balcão presencial: [XX%]\n\n"
        "*2. DADOS PÚBLICOS EXTERNOS CONSOLIDADOS*\n"
        f"• PNCP (30d): {pncp['total_processos']} processos ({_fmt_brl(pncp['valor_total_estimado'])})\n"
        f"• TCE-SP ({tcesp['referencia']}): Receitas {_fmt_brl(tcesp['total_receitas'])} | "
        f"Despesas {_fmt_brl(tcesp['total_despesas'])}\n"
        f"• Siconfi RREO ({siconfi['exercicio']}): {siconfi['total_linhas']} linhas fiscais\n"
        f"• IBGE População ({ultimo_pop['ano']}): {ultimo_pop['populacao_estimada']} habitantes\n\n"
        "*3. PRIORIDADES DA PRÓXIMA SEMANA*\n"
        "• [Projeto/Entrega 1]\n"
        "• [Projeto/Entrega 2]"
    )

    return {"matinal": matinal, "semanal": semanal}


def main() -> None:
    SOURCES_DIR.mkdir(parents=True, exist_ok=True)
    pncp = coletar_pncp(30)
    tcesp = coletar_tcesp()
    siconfi = coletar_siconfi()
    ibge = coletar_ibge()
    briefings = montar_briefings(pncp, tcesp, siconfi, ibge)

    agora_brt = datetime.now(timezone(timedelta(hours=-3))).isoformat()
    secretario_payload = {
        "updated_at": agora_brt,
        "municipio": "Boituva",
        "codigo_ibge": CODIGO_IBGE,
        "pncp": pncp,
        "tcesp": tcesp,
        "siconfi": {
            "exercicio": siconfi["exercicio"],
            "bimestre": siconfi["bimestre"],
            "total_linhas": siconfi["total_linhas"],
            "erros": siconfi["erros"],
        },
        "ibge": ibge,
        "briefings": briefings,
    }

    (SOURCES_DIR / "secretario.json").write_text(
        json.dumps(secretario_payload, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )

    if siconfi["total_linhas"] > 0:
        siconfi_payload = {
            "status": "ok",
            "summary": [
                {
                    "an_exercicio": siconfi["exercicio"],
                    "nr_periodo": siconfi["bimestre"],
                    "registros": siconfi["total_linhas"],
                    "has_more": False,
                }
            ],
            "detail": siconfi["amostra"],
        }
        (SOURCES_DIR / "siconfi.json").write_text(
            json.dumps(siconfi_payload, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )

    print(
        f"[OK] secretario.json atualizado em {agora_brt} | "
        f"PNCP={pncp['total_processos']} | TCE-SP={tcesp['referencia']} | "
        f"Siconfi={siconfi['total_linhas']} | IBGE={len(ibge['populacao_serie'])}"
    )


if __name__ == "__main__":
    main()
