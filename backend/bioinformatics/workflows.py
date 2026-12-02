"""Optional command-line and web-service integrations for advanced workflows."""
import os, shutil, subprocess, tempfile, time, re
from pathlib import Path
from Bio import SeqIO, Entrez, Phylo
from Bio.Phylo.TreeConstruction import DistanceMatrix, DistanceTreeConstructor
from Bio.Seq import Seq
from Bio.SeqRecord import SeqRecord
from Bio.Align import MultipleSeqAlignment


def parse_fasta_text(text):
    from io import StringIO
    records=list(SeqIO.parse(StringIO(text), 'fasta'))
    if len(records)<2: raise ValueError('Provide at least two FASTA sequences.')
    if any(not str(r.seq).strip() for r in records): raise ValueError('FASTA records cannot be empty.')
    return records


def run_msa(text, engine='muscle'):
    records=parse_fasta_text(text)
    binary = shutil.which('muscle') if engine=='muscle' else shutil.which('clustalo')
    if not binary: raise RuntimeError(f'{engine} executable not found. Install MUSCLE or Clustal Omega and add it to PATH.')
    with tempfile.TemporaryDirectory() as td:
        inp, out = Path(td)/'input.fasta', Path(td)/'aligned.fasta'
        SeqIO.write(records, inp, 'fasta')
        if engine=='muscle':
            version=subprocess.run([binary,'-version'],capture_output=True,text=True,timeout=15).stdout.strip()
            cmd=[binary,'-align',str(inp),'-output',str(out)]
        else:
            version=subprocess.run([binary,'--version'],capture_output=True,text=True,timeout=15).stdout.strip()
            cmd=[binary,'-i',str(inp),'-o',str(out),'--force']
        p=subprocess.run(cmd,capture_output=True,text=True,timeout=300)
        if p.returncode or not out.exists(): raise RuntimeError((p.stderr or p.stdout or 'Alignment failed')[-1500:])
        aligned=list(SeqIO.parse(out,'fasta'))
        if not aligned: raise RuntimeError('Aligner returned no sequences.')
        return {'engine':engine,'version':version,'aligned_fasta':out.read_text(),'records':[{'id':r.id,'sequence':str(r.seq)} for r in aligned], 'alignment_length':len(aligned[0].seq)}


def build_tree(names, matrix, method='upgma'):
    if len(names)<3 or len(set(names))!=len(names): raise ValueError('Provide at least three unique taxon names.')
    n=len(names)
    if len(matrix)!=n or any(len(row)!=n for row in matrix): raise ValueError('Distance matrix must be square and match the taxon count.')
    vals=[]
    for i in range(n):
        row=[]
        for j in range(n):
            try: v=float(matrix[i][j])
            except Exception: raise ValueError('All distances must be numeric.')
            if v<0: raise ValueError('Distances cannot be negative.')
            if abs(v-float(matrix[j][i]))>1e-8: raise ValueError('Distance matrix must be symmetric.')
            if i==j and abs(v)>1e-8: raise ValueError('Diagonal distances must be zero.')
            row.append(v)
        vals.append(row)
    lower=[]
    for i in range(n): lower.append([vals[i][j] for j in range(i+1)])
    dm=DistanceMatrix(names,lower)
    constructor=DistanceTreeConstructor()
    tree=constructor.upgma(dm) if method=='upgma' else constructor.nj(dm)
    from io import StringIO
    out=StringIO(); Phylo.write(tree,out,'newick')
    return {'method':method.upper(),'newick':out.getvalue().strip(),'rooted':bool(tree.rooted),'terminals':[t.name for t in tree.get_terminals()], 'explanation':[{'step':1,'process':'Validate distance matrix','explanation':'Check unique taxa, symmetry, non-negative values and a zero diagonal.'},{'step':2,'process':'Select clusters','explanation':'UPGMA merges the closest clusters using arithmetic mean distances; Neighbor Joining uses the Q criterion.'},{'step':3,'process':'Build tree','explanation':'The distance-tree constructor estimates branch lengths and joins until the tree is complete.'},{'step':4,'process':'Export','explanation':'Newick output can be opened in compatible tree viewers.'}]}


def ncbi_blast(sequence, program='blastn', database='nt', email=None):
    seq=re.sub(r'\s+','',sequence).upper()
    if not seq or not re.fullmatch(r'[ACGTUNRYKMSWBDHV]+',seq): raise ValueError('Enter a valid nucleotide sequence.')
    Entrez.email=email or os.getenv('NCBI_EMAIL','')
    if not Entrez.email: raise ValueError('Set NCBI_EMAIL in backend environment before using NCBI BLAST.')
    from Bio.Blast import NCBIWWW, NCBIXML
    handle=NCBIWWW.qblast(program,database,seq,format_type='XML')
    try:
        record=NCBIXML.read(handle)
        hits=[]
        for alignment in record.alignments[:20]:
            for hsp in alignment.hsps[:1]:
                hits.append({'title':alignment.title,'accession':alignment.accession,'length':alignment.length,'identity':hsp.identities,'alignment_length':hsp.align_length,'identity_percent':round(100*hsp.identities/max(1,hsp.align_length),2),'evalue':hsp.expect,'bit_score':hsp.bits})
        return {'program':program,'database':database,'query_length':len(seq),'hits':hits}
    finally: handle.close()


def fastq_qc(file_storage):
    from Bio.SeqIO.QualityIO import FastqGeneralIterator
    name=(file_storage.filename or 'reads.fastq').lower()
    if not (name.endswith('.fastq') or name.endswith('.fq') or name.endswith('.fastq.gz') or name.endswith('.fq.gz')): raise ValueError('Upload a .fastq, .fq, .fastq.gz or .fq.gz file.')
    import gzip
    raw=file_storage.read()
    import io
    stream=gzip.open(io.BytesIO(raw),'rt') if name.endswith('.gz') else io.StringIO(raw.decode('utf-8'))
    count=0; lengths=[]; gc=0; bases=0; qsum=0; qcount=0; ncount=0
    for title,seq,qual in FastqGeneralIterator(stream):
        count+=1; lengths.append(len(seq)); bases+=len(seq); gc+=sum(c in 'GCgc' for c in seq); ncount+=seq.upper().count('N')
        qsum+=sum(max(0,ord(c)-33) for c in qual); qcount+=len(qual)
    if count==0: raise ValueError('No FASTQ reads found; check file format.')
    lengths.sort()
    return {'file':file_storage.filename,'reads':count,'total_bases':bases,'min_length':lengths[0],'max_length':lengths[-1],'mean_length':round(bases/count,2),'gc_percent':round(gc/max(1,bases)*100,2),'n_bases':ncount,'mean_phred_quality':round(qsum/max(1,qcount),2),'note':'FastQC-style summary. Full FastQC module plots and adapter databases are not included in this lightweight report.'}


def run_spades(read1, read2=None, single=None, output_dir=None):
    binary=shutil.which('spades.py') or shutil.which('spades')
    if not binary: raise RuntimeError('SPAdes was not found. Install SPAdes on the server and configure PATH.')
    if not read1 and not single: raise ValueError('Provide paired read 1 or single-end reads.')
    out=Path(output_dir or tempfile.mkdtemp(prefix='spades-')).resolve()
    cmd=[binary,'-o',str(out)]
    if single: cmd += ['-s',str(single)]
    else:
        cmd += ['-1',str(read1)]
        if read2: cmd += ['-2',str(read2)]
    p=subprocess.run(cmd,capture_output=True,text=True,timeout=60*60*12)
    if p.returncode: raise RuntimeError((p.stderr or p.stdout or 'SPAdes failed')[-2000:])
    contigs=out/'contigs.fasta'
    return {'output_directory':str(out),'contigs_fasta':str(contigs) if contigs.exists() else None,'stdout_tail':p.stdout[-1500:]}


def run_deseq2(counts_csv, metadata_csv, output_csv):
    rscript=shutil.which('Rscript')
    script=Path(__file__).resolve().parent.parent/'scripts'/'deseq2_analysis.R'
    if not rscript: raise RuntimeError('Rscript not found. Install R and DESeq2 before running RNA-Seq analysis.')
    p=subprocess.run([rscript,str(script),counts_csv,metadata_csv,output_csv],capture_output=True,text=True,timeout=60*60)
    if p.returncode: raise RuntimeError((p.stderr or p.stdout or 'DESeq2 failed')[-2000:])
    return {'results_csv':output_csv,'stdout':p.stdout[-2000:]}
