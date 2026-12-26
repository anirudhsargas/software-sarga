import React, { useEffect, useRef, useState } from 'react';
import auth from '../services/auth';

const origin = 'https://sargaprinters.in';
const endpoint = origin + '/api/software-gallery';
const dataUrl = file => new Promise((resolve, reject) => {
    const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = reject; reader.readAsDataURL(file);
});
async function galleryRequest(path, options = {}) {
    const token = auth.getToken();
    if (!token) throw new Error('Sign in to your software account again.');
    const response = await fetch(endpoint + path, { ...options, headers: { Authorization: 'Bearer ' + token, ...(options.body ? { 'Content-Type':'application/json' } : {}) }, cache:'no-store' });
    if (!response.ok) { let body; try { body = await response.json(); } catch { /* keep fallback */ } throw new Error(body?.error || 'Gallery unavailable.'); }
    return response;
}
async function makeThumbnails(file) {
    const bitmap = await createImageBitmap(file), result = {};
    try {
        for (const size of [360, 720]) {
            const canvas = document.createElement('canvas'); canvas.width = Math.min(size, bitmap.width); canvas.height = Math.max(1, Math.round(bitmap.height * canvas.width / bitmap.width));
            canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
            const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', .86));
            if (!blob || blob.type !== 'image/webp') throw new Error('Thumbnail generation failed.');
            result[size] = await dataUrl(blob);
        }
        return result;
    } finally { bitmap.close(); }
}
function ModelThumbnail({ model, mediaPath }) {
    const [source, setSource] = useState('');
    useEffect(() => {
        let cancelled = false, objectUrl;
        galleryRequest(mediaPath + '?size=360').then(r => r.blob()).then(blob => {
            if (!cancelled) { objectUrl = URL.createObjectURL(blob); setSource(objectUrl); }
        }).catch(() => {});
        return () => { cancelled = true; if (objectUrl) URL.revokeObjectURL(objectUrl); };
    }, [model.id, mediaPath]);
    return source ? <img src={source} alt={model.name || model.code} style={{ width:80, height:100, objectFit:'contain' }} /> : <span>Preview unavailable</span>;
}
export default function WebsiteGalleryManager({ galleryUrl, productId }) {
    const category = /^\/wedding-cards\?category=([a-z0-9-]{1,80})$/.exec(galleryUrl || '')?.[1];
    const generic = galleryUrl === '/models?product=' + productId;
    const modelPath = generic ? '/products/' + productId + '/models' : '/wedding/models';
    const [models, setModels] = useState([]), [code, setCode] = useState(''), [name, setName] = useState(''), [description, setDescription] = useState('');
    const [file, setFile] = useState(null), [published, setPublished] = useState(false), [error, setError] = useState(''), [message, setMessage] = useState('');
    const [busy, setBusy] = useState(false), [page, setPage] = useState(0);
    const fileInput = useRef(null);
    const load = async () => {
        const response = await galleryRequest(generic ? modelPath : '/wedding/admin'); const data = await response.json();
        if (!generic && !data.categories.some(c => c.id === category)) throw new Error('Gallery category not found. Check the gallery link.');
        setModels(generic ? data.models : data.models.filter(m => m.category_id === category));
    };
    useEffect(() => { let active = true; setModels([]); setError(''); setPage(0); if (category || generic) load().catch(e => { if (active) setError(e.message); }); return () => { active = false; }; }, [category, generic, productId]);
    const submit = async () => {
        setError(''); setMessage('');
        if (!file || !['image/png','image/jpeg'].includes(file.type) || file.size > 5 * 1024 * 1024) { setError('Choose a PNG or JPG under 5 MB.'); return; }
        setBusy(true);
        try {
            const artwork = await dataUrl(file);
            const response = await galleryRequest(modelPath, { method:'POST', body:JSON.stringify({ category, code, name: name || code, description, artwork, published }) });
            const created = await response.json();
            try { await galleryRequest(modelPath + '/' + created.id + '/thumbnails', { method:'PUT', body:JSON.stringify(await makeThumbnails(file)) }); }
            catch { setMessage('Model saved. Thumbnail generation was unavailable; the original image will be used.'); }
            setCode(''); setName(''); setDescription(''); setFile(null); setPublished(false); if (fileInput.current) fileInput.current.value = '';
            await load(); setMessage(prev => prev || 'Model saved.');
        } catch (err) { setError(err.message); } finally { setBusy(false); }
    };
    const toggle = async model => {
        setBusy(true); setError('');
        try { await galleryRequest(modelPath + '/' + model.id, { method:'PUT', body:JSON.stringify({ published:!model.published }) }); await load(); }
        catch (err) { setError(err.message); } finally { setBusy(false); }
    };
    if (!category && !generic) return <p>Select and save a gallery above to manage its models here.</p>;
    const items = models.slice(page * 12, page * 12 + 12), pages = Math.max(1, Math.ceil(models.length / 12));
    return <section className="stack-sm" style={{ marginTop:20 }}><h4>Gallery models</h4><p>Upload finished PNG or JPG artwork. Check that customer details are safe to publish.</p>
        {error && <p role="alert">{error}</p>}{message && <p role="status">{message}</p>}
        <div className="stack-sm">
            <label className="label">Model code<input className="input-field" maxLength={60} value={code} onChange={e => setCode(e.target.value)} /></label>
            <label className="label">Model name<input className="input-field" maxLength={100} value={name} onChange={e => setName(e.target.value)} /></label>
            <label className="label">Description<textarea className="input-field" maxLength={2000} value={description} onChange={e => setDescription(e.target.value)} /></label>
            <label className="label">Finished artwork<input ref={fileInput} type="file" accept="image/png,image/jpeg" onChange={e => setFile(e.target.files?.[0] || null)} /></label>
            <label><input type="checkbox" checked={published} onChange={e => setPublished(e.target.checked)} /> Publish immediately</label>
            <button type="button" className="btn btn-primary" disabled={busy || !code.trim() || !file} onClick={submit}>Upload model</button>
        </div>
        {items.map(model => <div className="row gap-md" key={model.id}><ModelThumbnail model={model} mediaPath={generic ? modelPath + '/' + model.id + '/media' : '/wedding/media/model/' + model.id} /><div><strong>{model.name || model.code}</strong><p>{model.code} · {model.published ? 'Published' : 'Draft'}</p><button type="button" className="btn btn-ghost" disabled={busy} onClick={() => toggle(model)}>{model.published ? 'Unpublish' : 'Publish'}</button></div></div>)}
        {pages > 1 && <div className="row gap-sm"><button type="button" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</button><span>Page {page + 1} of {pages}</span><button type="button" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>Next</button></div>}
    </section>;
}
