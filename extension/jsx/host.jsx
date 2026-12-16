// ForeverPin - by revmpt
// Lado do Premiere (ExtendScript, ES3): importa a midia e coloca na timeline.
// Respostas em texto simples: "OK|..." ou "ERR|mensagem".

var FP_BIN_NAME = "ForeverPin";

function fp_ping() {
    return "OK|" + app.version;
}

function fp_err(msg) { return "ERR|" + msg; }

function fp_norm(p) {
    return String(p).replace(/\//g, "\\").toLowerCase();
}

function fp_getBin() {
    var root = app.project.rootItem;
    for (var i = 0; i < root.children.numItems; i++) {
        var c = root.children[i];
        if (c && c.type === ProjectItemType.BIN && c.name === FP_BIN_NAME) return c;
    }
    return root.createBin(FP_BIN_NAME);
}

function fp_findInBin(bin, path) {
    var target = fp_norm(path);
    for (var i = 0; i < bin.children.numItems; i++) {
        var c = bin.children[i];
        try {
            if (c && c.type === ProjectItemType.CLIP && fp_norm(c.getMediaPath()) === target) return c;
        } catch (e) {}
    }
    return null;
}

function fp_getItem(path) {
    var bin = fp_getBin();
    var item = fp_findInBin(bin, path);
    if (item) return item;
    app.project.importFiles([path], true, bin, false);
    return fp_findInBin(bin, path);
}

// Algum clipe da trilha ocupa o intervalo [a, b)?
function fp_busy(track, a, b) {
    for (var i = 0; i < track.clips.numItems; i++) {
        var c = track.clips[i];
        var s = c.start.seconds, e = c.end.seconds;
        if (s < b - 0.0001 && e > a + 0.0001) return true;
    }
    return false;
}

function fp_addVideoTrack(seq) {
    try {
        app.enableQE();
        var qs = qe.project.getActiveSequence();
        // (qtd de video, depois da trilha, qtd de audio)
        qs.addTracks(1, seq.videoTracks.numTracks, 0);
        return true;
    } catch (e) {
        return false;
    }
}

function fp_findClipAt(track, t) {
    for (var i = 0; i < track.clips.numItems; i++) {
        var c = track.clips[i];
        if (Math.abs(c.start.seconds - t) < 0.05) return c;
    }
    return null;
}

function fp_motion(clip) {
    for (var i = 0; i < clip.components.numItems; i++) {
        var comp = clip.components[i];
        if (comp && (comp.matchName === "AE.ADBE Motion" || comp.displayName === "Motion" || comp.displayName === "Movimento")) return comp;
    }
    return null;
}

// path: arquivo local | isVideo: "1"/"0" | mode: "above" ou "fixed" | trackNum: 1..N
// dur: segundos para imagens | fit: "none" | "fit" | "fill" | w,h: tamanho original da midia
function fp_insert(path, isVideo, mode, trackNum, dur, fit, w, h) {
    try {
        var seq = app.project.activeSequence;
        if (!seq) return fp_err("Abra uma sequencia primeiro.");
        var item = fp_getItem(path);
        if (!item) return fp_err("Nao consegui importar o arquivo.");

        var length;
        if (isVideo !== "1") {
            dur = Number(dur) || 5;
            try { item.setInPoint(0, 4); } catch (e0) {}
            try { item.setOutPoint(dur, 4); } catch (e1) {}
            length = dur;
        } else {
            try { length = item.getOutPoint().seconds - item.getInPoint().seconds; } catch (e2) { length = 5; }
            if (!(length > 0)) length = 5;
        }

        var t = seq.getPlayerPosition().seconds;
        var tracks = seq.videoTracks;
        var idx;

        if (mode === "fixed") {
            idx = (Number(trackNum) || 1) - 1;
            while (idx >= tracks.numTracks) {
                if (!fp_addVideoTrack(seq)) return fp_err("A trilha V" + (idx + 1) + " nao existe.");
                tracks = seq.videoTracks;
            }
        } else {
            // "acima do video": primeira trilha livre acima do que esta na agulha
            var top = -1;
            for (var i = 0; i < tracks.numTracks; i++) {
                if (fp_busy(tracks[i], t, t + 0.001)) top = i;
            }
            idx = top + 1;
            while (idx < tracks.numTracks && fp_busy(tracks[idx], t, t + length)) idx++;
            if (idx >= tracks.numTracks) {
                if (!fp_addVideoTrack(seq)) return fp_err("Nao ha trilha livre acima. Crie uma trilha de video.");
                tracks = seq.videoTracks;
                if (idx >= tracks.numTracks) return fp_err("Nao ha trilha livre acima. Crie uma trilha de video.");
            }
        }

        var track = tracks[idx];
        track.overwriteClip(item, t);

        var clip = fp_findClipAt(track, t);
        if (clip && fit !== "none") {
            w = Number(w); h = Number(h);
            var fw = seq.frameSizeHorizontal, fh = seq.frameSizeVertical;
            if (w > 0 && h > 0 && fw > 0 && fh > 0) {
                var sx = fw / w, sy = fh / h;
                var s = (fit === "fill" ? Math.max(sx, sy) : Math.min(sx, sy)) * 100;
                var m = fp_motion(clip);
                if (m && m.properties.numItems > 1) {
                    try { m.properties[1].setValue(s, true); } catch (e3) {}
                }
            }
        }
        return "OK|V" + (idx + 1);
    } catch (e) {
        return fp_err(String(e));
    }
}

// ---------- limpeza do que foi desfeito (Ctrl+Z) ou apagado da timeline ----------

function fp_projectPath() {
    try { return "OK|" + app.project.path; } catch (e) { return fp_err(String(e)); }
}

function fp_findProject(projPath) {
    var target = fp_norm(projPath);
    for (var i = 0; i < app.projects.numProjects; i++) {
        var p = app.projects[i];
        try { if (fp_norm(p.path) === target) return p; } catch (e) {}
    }
    return null;
}

// Marca em "set" todos os arquivos usados em alguma sequencia do projeto.
function fp_collectUsed(proj, set) {
    for (var s = 0; s < proj.sequences.numSequences; s++) {
        var seq = proj.sequences[s];
        var groups = [seq.videoTracks, seq.audioTracks];
        for (var g = 0; g < groups.length; g++) {
            for (var t = 0; t < groups[g].numTracks; t++) {
                var tr = groups[g][t];
                for (var c = 0; c < tr.clips.numItems; c++) {
                    try {
                        var pi = tr.clips[c].projectItem;
                        if (pi) set[fp_norm(pi.getMediaPath())] = true;
                    } catch (e) {}
                }
            }
        }
    }
}

// Tira do painel Projeto (pasta ForeverPin) os itens desses arquivos.
// Devolve um texto curto dizendo o que aconteceu (vai para o registro).
function fp_removeItems(proj, list) {
    var root = proj.rootItem, bin = null, i, j;
    for (i = 0; i < root.children.numItems; i++) {
        var c0 = root.children[i];
        if (c0 && c0.type === ProjectItemType.BIN && c0.name === FP_BIN_NAME) { bin = c0; break; }
    }
    if (!bin) return "sem pasta ForeverPin";
    var victims = [];
    for (i = 0; i < bin.children.numItems; i++) {
        var c = bin.children[i];
        try {
            if (c && c.type === ProjectItemType.CLIP) {
                var mp = fp_norm(c.getMediaPath());
                for (j = 0; j < list.length; j++) { if (mp === list[j]) { victims.push(c); break; } }
            }
        } catch (e) {}
    }
    if (!victims.length) return "nada para tirar do projeto";
    var trash = bin.createBin("_foreverpin_remover");
    if (!trash || trash.type !== ProjectItemType.BIN) {
        trash = null;
        for (i = 0; i < bin.children.numItems; i++) {
            if (bin.children[i].name === "_foreverpin_remover") { trash = bin.children[i]; break; }
        }
    }
    if (!trash) return "nao consegui criar a pasta temporaria";
    var moved = 0, err = "";
    for (i = 0; i < victims.length; i++) { try { victims[i].moveBin(trash); moved++; } catch (e) { err = String(e); } }
    var del = "ok";
    try { trash.deleteBin(); } catch (e2) { del = String(e2); }
    return "tirados " + moved + "/" + victims.length + (err ? " (" + err + ")" : "") + ", apagar pasta: " + del;
}

// projPath: projeto onde a midia foi usada | filesStr: arquivos separados por "\n"
// Resposta: uma letra por arquivo: U (esta numa sequencia), N (nao esta: foi tirado do projeto), ? (projeto fechado)
function fp_check(projPath, filesStr) {
    try {
        var files = String(filesStr).split("\n"), out = [], i;
        var proj = fp_findProject(projPath);
        if (!proj) { for (i = 0; i < files.length; i++) out.push("?"); return "OK|" + out.join("") + "|projeto fechado (" + app.projects.numProjects + " abertos)"; }
        var used = {};
        fp_collectUsed(proj, used);
        var unused = [];
        for (i = 0; i < files.length; i++) {
            var f = fp_norm(files[i]);
            if (used[f]) out.push("U"); else { out.push("N"); unused.push(f); }
        }
        var info = unused.length ? fp_removeItems(proj, unused) : "";
        return "OK|" + out.join("") + "|" + info;
    } catch (e) {
        return fp_err(String(e));
    }
}

// ---------- aviso instantaneo: a sequencia mudou (inserir, apagar, Ctrl+Z) ----------
var FP_EVENT = "com.revmpt.foreverpin.structure";
var fp_xlib = null; // precisa ficar guardado para o CSXSEvent funcionar

function fp_onStructure() {
    try {
        var ev = new CSXSEvent();
        ev.type = FP_EVENT;
        ev.data = "";
        ev.dispatch();
    } catch (e) {}
}

function fp_bindEvents() {
    try {
        try { if (!fp_xlib) fp_xlib = new ExternalObject("lib:PlugPlugExternalObject"); } catch (e0) {}
        app.bind("onActiveSequenceStructureChanged", fp_onStructure);
        return "OK|1";
    } catch (e) {
        return fp_err(String(e));
    }
}
