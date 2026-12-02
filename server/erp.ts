import { cleanCpf, normalizeFullName } from '../src/shared/cpf.ts';
import {
  findLocalErpCustomerByCpf,
  getSettings,
  upsertErpCustomer,
} from './db.ts';

export interface ErpLookupResult {
  found: boolean;
  source: 'erp_api' | 'local_db';
  customer: {
    erpId: string;
    cpf: string;
    fullName: string;
  } | null;
}

/**
 * Consulta o cliente pelo CPF no ERP (via endpoint HTTP configurável ou banco de clientes sincronizado)
 * e retorna o Nome Completo + ID do cliente no ERP.
 *
 * Para conectar diretamente a um banco SQL externo do ERP (PostgreSQL, MySQL, SQL Server, Firebird),
 * basta substituir ou complementar o bloco abaixo mantendo o retorno { erpId, cpf, fullName }.
 */
export async function lookupCustomerInErp(rawCpf: string): Promise<ErpLookupResult> {
  const cpf = cleanCpf(rawCpf);
  const settings = getSettings();
  const erpApiUrl = (settings.erpApiUrl || process.env.ERP_API_URL || '').trim();

  // 1. Se houver URL de API do ERP configurada (ex: https://erp.suaempresa.local/api/clientes/{cpf})
  if (erpApiUrl) {
    try {
      const targetUrl = erpApiUrl.includes('{cpf}')
        ? erpApiUrl.replace('{cpf}', cpf)
        : `${erpApiUrl}${erpApiUrl.includes('?') ? '&' : '?'}cpf=${cpf}`;

      const headers: Record<string, string> = {
        Accept: 'application/json',
      };
      if (process.env.ERP_API_TOKEN) {
        headers.Authorization = `Bearer ${process.env.ERP_API_TOKEN}`;
      }

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 4500);

      const res = await fetch(targetUrl, {
        method: 'GET',
        headers,
        signal: controller.signal,
      });
      clearTimeout(timeout);

      if (res.ok) {
        const payload = (await res.json()) as Record<string, unknown>;
        const record =
          (Array.isArray(payload.data) ? payload.data[0] : payload.data || payload.customer || payload) as
            | Record<string, unknown>
            | undefined;

        if (record) {
          const rawId =
            record.erpId ??
            record.id ??
            record.codigo ??
            record.id_cliente ??
            record.cod_cliente;
          const rawName =
            record.fullName ??
            record.nome ??
            record.name ??
            record.razao_social ??
            record.nome_completo;

          if (rawId && rawName) {
            const synced = upsertErpCustomer({
              cpf,
              erpId: String(rawId),
              fullName: normalizeFullName(String(rawName)),
            });
            return {
              found: true,
              source: 'erp_api',
              customer: {
                erpId: synced.erpId,
                cpf: synced.cpf,
                fullName: synced.fullName,
              },
            };
          }
        }
      }
    } catch (err) {
      console.warn('[ERP Lookup] Falha ao consultar API externa, usando base local:', err);
    }
  }

  // 2. Consulta na tabela local erp_customers
  const local = findLocalErpCustomerByCpf(cpf);
  if (local) {
    return {
      found: true,
      source: 'local_db',
      customer: {
        erpId: local.erpId,
        cpf: local.cpf,
        fullName: local.fullName,
      },
    };
  }

  return {
    found: false,
    source: 'local_db',
    customer: null,
  };
}
