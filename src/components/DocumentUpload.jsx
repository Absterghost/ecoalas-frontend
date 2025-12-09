import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';

export default function DocumentUpload() {
  const { API_BASE_URL, currentUser } = useAuth();
  const token = currentUser?.token;

  const [file, setFile] = useState(null);
  const [status, setStatus] = useState('');
  const [progress, setProgress] = useState(0);
  const [busy, setBusy] = useState(false);

  const handleFile = (e) => {
    setStatus('');
    setProgress(0);
    const f = e.target.files[0];
    if (f && f.type !== 'application/pdf') {
      setStatus('Solo se permiten archivos PDF');
      setFile(null);
      return;
    }
    setFile(f || null);
  };

  // Usar presigned URL: solicitar al backend, luego PUT directo a S3, luego confirmar
  const handleUpload = async () => {
    if (!file) {
      setStatus('Selecciona un archivo PDF primero');
      return;
    }
    if (!token) {
      setStatus('No autorizado: inicia sesión como admin');
      return;
    }

    setBusy(true);
    setStatus('Solicitando URL de subida...');

    try {
      const presignRes = await fetch(`${API_BASE_URL}/api/documentos/presign`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ filename: file.name })
      });

      const presignBody = await presignRes.json();
      if (!presignRes.ok || !presignBody?.url) {
        // Fallback: subir via backend endpoint
        setStatus('No se pudo obtener presign. Subiendo vía backend...');
        await uploadViaBackend();
        return;
      }

      const { url, key } = presignBody;
      setStatus('Subiendo a S3...');

      // PUT directo a S3
      const putRes = await fetch(url, {
        method: 'PUT',
        headers: {
          'Content-Type': file.type
        },
        body: file
      });

      if (!putRes.ok) {
        setStatus('Error subiendo a S3. Intentando subida a backend...');
        await uploadViaBackend();
        return;
      }

      setStatus('Confirmando subida y solicitando procesamiento...');
      const completeRes = await fetch(`${API_BASE_URL}/api/documentos/presign/complete`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ key })
      });

      const completeBody = await completeRes.json();
      if (!completeRes.ok || !completeBody?.success) {
        setStatus('Error al procesar el archivo en el servidor');
      } else {
        setStatus('Archivo subido y procesado correctamente');
      }

    } catch (err) {
      console.error(err);
      setStatus('Error durante la subida. Intenta nuevamente');
    } finally {
      setBusy(false);
    }
  };

  // Fallback: subir directamente al backend (multer)
  const uploadViaBackend = async () => {
    try {
      const form = new FormData();
      form.append('file', file, file.name);
      const res = await fetch(`${API_BASE_URL}/api/documentos/subir`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`
        },
        body: form
      });
      const body = await res.json();
      if (!res.ok || !body?.success) {
        setStatus(body?.message || 'Error subiendo archivo al backend');
      } else {
        setStatus('Archivo subido y procesado (vía backend)');
      }
    } catch (err) {
      console.error(err);
      setStatus('Error subiendo al backend');
    }
  };

  return (
    <div className="p-4 bg-gray-800 rounded">
      <label className="block text-sm font-medium text-gray-300 mb-2">Seleccionar PDF</label>
      <input
        type="file"
        accept="application/pdf"
        onChange={handleFile}
        className="mb-4"
        disabled={busy}
      />

      {file && (
        <div className="mb-4 text-sm text-gray-200">
          <strong>Archivo:</strong> {file.name} — {(file.size / 1024 / 1024).toFixed(2)} MB
        </div>
      )}

      <div className="flex items-center gap-3">
        <button
          onClick={handleUpload}
          disabled={busy}
          className="px-4 py-2 bg-emerald-500 text-white rounded hover:bg-emerald-600 disabled:opacity-50"
        >
          {busy ? 'Subiendo...' : 'Subir documento'}
        </button>
        <button
          onClick={() => { setFile(null); setStatus(''); setProgress(0); }}
          className="px-3 py-2 bg-gray-700 text-gray-200 rounded hover:bg-gray-600"
          disabled={busy}
        >
          Limpiar
        </button>
      </div>

      {progress > 0 && (
        <div className="w-full bg-gray-700 h-2 rounded mt-3">
          <div className="bg-emerald-400 h-2 rounded" style={{ width: `${progress}%` }} />
        </div>
      )}

      {status && <p className="mt-3 text-sm text-gray-200">{status}</p>}
    </div>
  );
}
