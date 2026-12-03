import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  FileText,
  Save,
  Eye,
} from 'lucide-react';
import { useLanguage } from '../utils/i18n';
import {
  CHECK_SLIP_6_ROWS,
  findDocumentsForCodes,
  getDocSlotCode,
} from '../utils/checkSlip6';

export default function CheckSlip6Table({
  claim,
  documents = [],
  selectedDocId,
  onSelectDoc,
  readOnly = false,
  onVerifyDoc,
  busy = false,
}) {
  const { lang, t } = useLanguage();
  const [remarkDrafts, setRemarkDrafts] = useState({});

  useEffect(() => {
    const initial = {};
    for (const d of documents) {
      initial[d.id] = d.officer_remark || '';
    }
    setRemarkDrafts(initial);
  }, [documents]);

  const extraDocs = documents.filter((d) => !getDocSlotCode(d.doc_type));

  function docStatusPill(status) {
    if (status === 'Verified') {
      return {
        cls: 'bg-emerald-50 text-[#059669] border-emerald-200',
        label: t('offDocVerified'),
      };
    }
    if (status === 'Objection') {
      return {
        cls: 'bg-red-50 text-[#DC2626] border-red-200',
        label: t('offDocRejected'),
      };
    }
    return {
      cls: 'bg-amber-50 text-[#D97706] border-amber-200',
      label: t('offDocPending'),
    };
  }

  return (
    <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden shadow-sm">
      <div className="px-4 py-3 bg-[#F8FAFC] border-b border-[#E2E8F0]">
        <h5 className="text-xs sm:text-sm font-bold text-[#1E3A8A]">{t('cs6Title')}</h5>
        <p className="text-[11px] text-slate-500 mt-0.5">{t('cs6Subtitle')}</p>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-slate-50 border-b border-[#E2E8F0] text-[11px] font-bold text-slate-600">
              <th className="py-2.5 px-3 w-12">{t('cs6ColSr')}</th>
              <th className="py-2.5 px-3 min-w-[200px]">{t('cs6ColDoc')}</th>
              <th className="py-2.5 px-3 min-w-[220px]">{t('cs6ColStatus')}</th>
              <th className="py-2.5 px-3 min-w-[180px]">{t('cs6ColRemark')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E2E8F0]">
            {CHECK_SLIP_6_ROWS.map((row) => {
              if (row.isOnlineApp) {
                return (
                  <tr key={row.sr} className="bg-white">
                    <td className="py-2.5 px-3 font-bold text-slate-800 align-top">{row.sr}</td>
                    <td className="py-2.5 px-3 align-top">
                      <p className="font-semibold text-slate-900">
                        {lang === 'hi' ? row.hiName : row.enName}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {lang === 'hi' ? row.enName : row.hiName}
                      </p>
                    </td>
                    <td className="py-2.5 px-3 align-top">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[#059669] font-semibold">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>{t('cs6OnlineSubmitted')}</span>
                      </span>
                      <p className="text-[11px] font-mono text-slate-600 mt-1">
                        {claim?.application_no}
                      </p>
                    </td>
                    <td className="py-2.5 px-3 align-top text-slate-600">
                      Online ID {claim?.application_no}
                    </td>
                  </tr>
                );
              }

              const matchedDocs = findDocumentsForCodes(documents, row.codes);
              const isConditionalRequired =
                row.conditionalKey && Boolean(Number(claim?.[row.conditionalKey]));

              return (
                <tr key={row.sr} className="bg-white hover:bg-slate-50/50">
                  <td className="py-2.5 px-3 font-bold text-slate-800 align-top">{row.sr}</td>
                  <td className="py-2.5 px-3 align-top">
                    <p className="font-semibold text-slate-900">
                      {lang === 'hi' ? row.hiName : row.enName}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {lang === 'hi' ? row.enName : row.hiName}
                    </p>
                    {row.conditionalKey && (
                      <span
                        className={`mt-1 inline-block px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                          isConditionalRequired
                            ? 'bg-indigo-50 text-[#1E3A8A] border-indigo-200'
                            : 'bg-slate-100 text-slate-500 border-slate-200'
                        }`}
                      >
                        {isConditionalRequired ? t('wizConditionalReqTag') : t('cs6ConditionalBadge')}
                      </span>
                    )}
                  </td>

                  <td className="py-2.5 px-3 align-top space-y-2">
                    {matchedDocs.length === 0 ? (
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full font-semibold border ${
                          isConditionalRequired || !row.conditionalKey
                            ? 'bg-amber-50 text-[#D97706] border-amber-200'
                            : 'bg-slate-100 text-slate-500 border-slate-200'
                        }`}
                      >
                        {t('cs6NotReceived')}
                      </span>
                    ) : (
                      matchedDocs.map((doc) => {
                        const pill = docStatusPill(doc.verified_status);
                        const isSelected = selectedDocId === doc.id;
                        return (
                          <div
                            key={doc.id}
                            className={`p-2 rounded-lg border space-y-1.5 ${
                              isSelected
                                ? 'border-[#1E3A8A] bg-indigo-50/50'
                                : 'border-[#E2E8F0] bg-[#F8FAFC]'
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-1.5">
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50 text-[#059669] border border-emerald-200 font-semibold text-[10px]">
                                <CheckCircle2 className="w-3 h-3" />
                                <span>{t('cs6Received')}</span>
                              </span>
                              <span
                                className={`px-1.5 py-0.5 rounded-full text-[10px] font-semibold border ${pill.cls}`}
                              >
                                {pill.label}
                              </span>
                            </div>

                            <p
                              className="text-[11px] font-medium text-slate-800 truncate"
                              title={doc.doc_type}
                            >
                              {doc.doc_type}
                            </p>

                            <div className="flex flex-wrap items-center gap-1">
                              <button
                                type="button"
                                onClick={() => onSelectDoc?.(doc.id)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[#E2E8F0] bg-white hover:bg-indigo-50 text-[#1E3A8A] text-[11px] font-semibold"
                              >
                                <Eye className="w-3 h-3" />
                                <span>{t('offBtnPreview')}</span>
                              </button>
                              {!readOnly && onVerifyDoc && (
                                <>
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() =>
                                      onVerifyDoc(doc.id, 'Verified', remarkDrafts[doc.id] ?? '')
                                    }
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded border border-emerald-200 bg-white hover:bg-emerald-50 text-[#059669] text-[11px] font-semibold disabled:opacity-50"
                                  >
                                    <CheckCircle2 className="w-3 h-3" />
                                    <span>{t('offBtnVerifyDoc')}</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() =>
                                      onVerifyDoc(doc.id, 'Objection', remarkDrafts[doc.id] ?? '')
                                    }
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded border border-red-200 bg-white hover:bg-red-50 text-[#DC2626] text-[11px] font-semibold disabled:opacity-50"
                                  >
                                    <XCircle className="w-3 h-3" />
                                    <span>{t('offBtnRejectDoc')}</span>
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </td>

                  <td className="py-2.5 px-3 align-top space-y-2">
                    {matchedDocs.length === 0 ? (
                      <span className="text-slate-400">—</span>
                    ) : (
                      matchedDocs.map((doc) =>
                        readOnly ? (
                          <div
                            key={doc.id}
                            className="p-2 rounded border border-[#E2E8F0] bg-[#F8FAFC] text-[11px] text-slate-700"
                          >
                            {doc.officer_remark || '—'}
                          </div>
                        ) : (
                          <div key={doc.id} className="flex items-center gap-1">
                            <input
                              type="text"
                              value={remarkDrafts[doc.id] ?? ''}
                              onChange={(e) =>
                                setRemarkDrafts((prev) => ({
                                  ...prev,
                                  [doc.id]: e.target.value,
                                }))
                              }
                              placeholder={t('cs6RemarkPlaceholder')}
                              className="w-full px-2 py-1.5 text-[11px] border border-[#E2E8F0] rounded bg-white"
                            />
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                onVerifyDoc?.(
                                  doc.id,
                                  doc.verified_status,
                                  remarkDrafts[doc.id] ?? ''
                                )
                              }
                              className="p-1.5 rounded border border-[#E2E8F0] bg-white hover:bg-indigo-50 text-[#1E3A8A] shrink-0"
                              title={t('cs6SaveRemarkBtn')}
                            >
                              <Save className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )
                      )
                    )}
                  </td>
                </tr>
              );
            })}

            {/* Extra Attachments (e.g. Officer Payment Voucher) */}
            {extraDocs.length > 0 && (
              <tr className="bg-slate-50/70">
                <td className="py-2.5 px-3 font-bold text-slate-600 align-top">+</td>
                <td className="py-2.5 px-3 align-top font-semibold text-slate-800">
                  Additional / Payment Voucher Attachments
                </td>
                <td className="py-2.5 px-3 align-top space-y-1.5" colSpan={2}>
                  {extraDocs.map((doc) => (
                    <div
                      key={doc.id}
                      className="flex items-center justify-between gap-2 p-2 rounded-lg border border-[#E2E8F0] bg-white"
                    >
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-800 truncate">
                        <FileText className="w-3.5 h-3.5 text-[#1E3A8A] shrink-0" />
                        <span className="truncate">
                          {doc.doc_type} ({doc.file_name})
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => onSelectDoc?.(doc.id)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[#E2E8F0] text-[11px] font-semibold text-[#1E3A8A] hover:bg-indigo-50 shrink-0"
                      >
                        <Eye className="w-3 h-3" />
                        <span>{t('offBtnPreview')}</span>
                      </button>
                    </div>
                  ))}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
