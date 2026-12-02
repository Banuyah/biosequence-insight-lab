# Source analysis and expanded BioSequence Insight Lab

## Uploaded archive review

### `bioinformatics-master (1).zip`
This archive is a course website for BIO331: Introduction to Bioinformatics. Its materials include:
- DNA sequence analysis and BLAST
- Multiple sequence alignment (MUSCLE)
- Phylogenetics, bootstrap support and tree visualization
- Genome assembly workflows, including Velvet, SPAdes, MEGAHIT, Unicycler and QUAST
- Short-read quality control and mapping
- Metagenomics and taxonomic classification
- Scripting, algorithms and reproducible analysis

### `Bioinformatics-master.zip`
This archive contains practical R-based bioinformatics projects and tutorials:
- Data visualization, PCA, k-means and hierarchical clustering
- Protein structure analysis with Bio3D, structural superposition and RMSD
- Protein-ligand docking and normal-mode analysis
- Genome informatics and short-read/base-quality interpretation
- RNA-Seq and differential expression with DESeq2
- Gene annotation and pathway analysis (GO, KEGG, Reactome)
- Cancer genomics, variant summaries, MAF and oncoplots

## Added to this application
- A first-entry sign-in screen with a Forgot password view.
- New Multiple Sequence Alignment workspace with FASTA-set validation and a result/explanation workflow.
- New Phylogenetics workspace explaining UPGMA and Neighbor Joining in step tables.
- New Sequencing & Assembly workspace with a read composition check, sequencing technology comparison and assembly workflow.
- New Genomics & Omics workspace covering BLAST, metagenomics, RNA-Seq, pathway enrichment, variant/cancer genomics, structural bioinformatics and PCA/clustering.
- Existing sequence tools, pairwise alignment explanation table, k-mer and codon usage tools remain in place.

## Important implementation limitations
The sign-in is a local UI prototype only: it stores the entered email in browser localStorage and does not authenticate a real user. The Forgot password view explains that a configured server-side email/reset service is required. Do not use real credentials or deploy this as secure authentication.

The new MSA page validates FASTA input but does not execute MUSCLE/Clustal Omega. The phylogenetics page explains UPGMA and Neighbor Joining but does not infer trees from uploaded alignments. Sequencing/omics pages are workflow and educational modules; BLAST, FastQC, assembly, DESeq2 and pathway analysis need dedicated external/local engines and datasets before they can be represented as executed analyses.

## Build verification
Backend Python files pass syntax compilation. Frontend production build could not be run in this environment because frontend dependencies (Vite) are not installed. Run `npm install` in `frontend`, then `npm run build` to verify locally.
