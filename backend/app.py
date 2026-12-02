from flask import Flask, jsonify, request
from flask_cors import CORS
from bioinformatics.sequence_stats import analyze_sequence, reverse_complement, transcribe_dna
from bioinformatics.translation import translate_dna, find_orfs
from bioinformatics.motif_search import find_motif
from bioinformatics.alignment import pairwise_align
from bioinformatics.protein import analyze_protein
from bioinformatics.sequence_analytics import kmer_frequency, codon_usage
from bioinformatics import workflows, auth
from flask import send_file
import os, tempfile, pathlib

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 100 * 1024 * 1024
app.config["SECRET_KEY"] = os.getenv("SECRET_KEY", "development-only-change-this-secret")
CORS(app, resources={r"/api/*": {"origins": "*"}})


def payload():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        raise ValueError("Request body must be a JSON object.")
    return data


def required_text(data, key):
    value = data.get(key)
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f"'{key}' is required and must be text.")
    return value


@app.errorhandler(413)
def request_too_large(_error):
    return jsonify({"error": "Request is too large. Please use a shorter sequence."}), 413


@app.get("/api/health")
def health():
    return jsonify({"status": "ok", "service": "biosequence-insight-lab"})


@app.post("/api/analyze")
def analyze():
    try:
        data = payload()
        result = analyze_sequence(required_text(data, "sequence"), data.get("sequence_type", "dna"))
        return jsonify(result)
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400


@app.post("/api/transform")
def transform():
    try:
        data = payload()
        sequence = required_text(data, "sequence")
        operation = data.get("operation", "reverse_complement")
        if operation == "reverse_complement":
            result = reverse_complement(sequence)
        elif operation == "transcribe":
            result = transcribe_dna(sequence)
        else:
            raise ValueError("operation must be reverse_complement or transcribe.")
        return jsonify({"operation": operation, "result": result})
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400


@app.post("/api/translate")
def translate():
    try:
        data = payload()
        result = translate_dna(required_text(data, "sequence"),
                               int(data.get("frame", 0)),
                               bool(data.get("to_stop", False)))
        return jsonify(result)
    except (ValueError, TypeError) as exc:
        return jsonify({"error": str(exc)}), 400


@app.post("/api/orfs")
def orfs():
    try:
        data = payload()
        result = find_orfs(required_text(data, "sequence"), int(data.get("min_aa", 10)))
        return jsonify(result)
    except (ValueError, TypeError) as exc:
        return jsonify({"error": str(exc)}), 400


@app.post("/api/motifs")
def motifs():
    try:
        data = payload()
        result = find_motif(required_text(data, "sequence"), required_text(data, "motif"))
        return jsonify(result)
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400


@app.post("/api/protein")
def protein():
    try:
        data = payload()
        result = analyze_protein(required_text(data, "sequence"))
        return jsonify(result)
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400



@app.post("/api/kmers")
def kmers():
    try:
        data = payload()
        result = kmer_frequency(required_text(data, "sequence"),
                                int(data.get("k", 3)),
                                data.get("sequence_type", "dna"))
        return jsonify(result)
    except (ValueError, TypeError) as exc:
        return jsonify({"error": str(exc)}), 400


@app.post("/api/codon-usage")
def codon_usage_api():
    try:
        data = payload()
        return jsonify(codon_usage(required_text(data, "sequence")))
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400

@app.post("/api/align")
def align():
    try:
        data = payload()
        result = pairwise_align(
            required_text(data, "sequence_a"),
            required_text(data, "sequence_b"),
            data.get("mode", "global"),
            data.get("match", 2),
            data.get("mismatch", -1),
            data.get("gap", -2),
        )
        return jsonify(result)
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400




@app.post("/api/auth/register")
def auth_register():
    try:
        d=payload(); user=auth.register(required_text(d,"name"),required_text(d,"email"),required_text(d,"password"))
        return jsonify({"user":user}),201
    except ValueError as e: return jsonify({"error":str(e)}),400
    except Exception as e: return jsonify({"error":str(e)}),500

@app.post("/api/auth/login")
def auth_login():
    try:
        d=payload(); user=auth.login(required_text(d,"email"),required_text(d,"password")); from flask import session; session["user_email"]=user["email"]; return jsonify({"user":user})
    except ValueError as e: return jsonify({"error":str(e)}),401

@app.post("/api/auth/forgot")
def auth_forgot():
    try:
        d=payload(); auth.send_reset(required_text(d,"email"),os.getenv("FRONTEND_BASE_URL","http://localhost:5173"))
        return jsonify({"message":"If an account exists for that address, a password reset email has been sent."})
    except Exception as e: return jsonify({"error":str(e)}),500

@app.post("/api/auth/reset")
def auth_reset():
    try:
        d=payload(); auth.reset_password(required_text(d,"token"),required_text(d,"password"))
        from flask import session; session.clear(); return jsonify({"message":"Password updated. You can now sign in."})
    except ValueError as e: return jsonify({"error":str(e)}),400
    except Exception as e: return jsonify({"error":str(e)}),500

@app.post("/api/msa")
def msa_api():
    try:
        d=payload(); return jsonify(workflows.run_msa(required_text(d,"fasta"),d.get("engine","muscle")))
    except ValueError as e: return jsonify({"error":str(e)}),400
    except Exception as e: return jsonify({"error":str(e)}),500

@app.post("/api/phylo/tree")
def phylo_tree_api():
    try:
        d=payload(); return jsonify(workflows.build_tree(d.get("names",[]),d.get("matrix",[]),d.get("method","upgma")))
    except ValueError as e: return jsonify({"error":str(e)}),400

@app.post("/api/blast")
def blast_api():
    try:
        d=payload(); return jsonify(workflows.ncbi_blast(required_text(d,"sequence"),d.get("program","blastn"),d.get("database","nt"),d.get("email")))
    except ValueError as e: return jsonify({"error":str(e)}),400
    except Exception as e: return jsonify({"error":str(e)}),502

@app.post("/api/fastq/qc")
def fastq_qc_api():
    try:
        f=request.files.get('file')
        if not f: raise ValueError('Choose a FASTQ file.')
        return jsonify(workflows.fastq_qc(f))
    except ValueError as e: return jsonify({"error":str(e)}),400
    except Exception as e: return jsonify({"error":str(e)}),400

@app.post("/api/assembly/spades")
def spades_api():
    try:
        f1=request.files.get('read1'); f2=request.files.get('read2'); fs=request.files.get('single')
        upload_dir=pathlib.Path(__file__).resolve().parent/'uploads'; upload_dir.mkdir(exist_ok=True)
        result_dir=pathlib.Path(__file__).resolve().parent/'results'; result_dir.mkdir(exist_ok=True)
        job_id=__import__('uuid').uuid4().hex
        paths=[]
        for index,f in enumerate((f1,f2,fs)):
            if f:
                suffix=pathlib.Path(f.filename).suffix or '.fastq'
                dest=upload_dir/f'{job_id}_{index}{suffix}'; f.save(dest); paths.append(str(dest))
            else: paths.append(None)
        return jsonify(workflows.run_spades(paths[0],paths[1],paths[2],str(result_dir/job_id)))
    except ValueError as e: return jsonify({"error":str(e)}),400
    except Exception as e: return jsonify({"error":str(e)}),500

@app.post("/api/rnaseq/deseq2")
def deseq2_api():
    try:
        counts=request.files.get('counts'); metadata=request.files.get('metadata')
        if not counts or not metadata: raise ValueError('Upload count matrix CSV and sample metadata CSV.')
        with tempfile.TemporaryDirectory(prefix='bsi-deseq2-') as td:
            cp=pathlib.Path(td)/'counts.csv'; mp=pathlib.Path(td)/'metadata.csv'; op=pathlib.Path(td)/'deseq2-results.csv'
            counts.save(cp); metadata.save(mp); result=workflows.run_deseq2(str(cp),str(mp),str(op))
            result['results_csv_content']=op.read_text() if op.exists() else ''
            return jsonify(result)
    except ValueError as e: return jsonify({"error":str(e)}),400
    except Exception as e: return jsonify({"error":str(e)}),500


if __name__ == "__main__":
    app.config["MAX_CONTENT_LENGTH"] = 2 * 1024 * 1024
    app.run(host="127.0.0.1", port=5000, debug=True)
