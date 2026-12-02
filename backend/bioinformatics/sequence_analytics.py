from collections import Counter
from .sequence_stats import validate_sequence


def kmer_frequency(sequence: str, k: int = 3, sequence_type: str = "dna") -> dict:
    seq, warnings = validate_sequence(sequence, sequence_type)
    if not isinstance(k, int) or k < 1 or k > 10:
        raise ValueError("k must be an integer between 1 and 10.")
    kmers = [seq[i:i+k] for i in range(max(0, len(seq)-k+1))]
    valid = [word for word in kmers if all(ch in "ACGTU" for ch in word)]
    counts = Counter(valid)
    total = len(valid)
    ranked = [{"kmer": word, "count": count,
               "frequency_percent": round(count / total * 100, 3) if total else 0}
              for word, count in counts.most_common()]
    return {"k": k, "total_windows": len(kmers), "valid_windows": total,
            "unique_kmers": len(counts), "results": ranked[:100], "warnings": warnings}


def codon_usage(sequence: str) -> dict:
    seq, warnings = validate_sequence(sequence, "dna")
    coding = seq[:len(seq) - (len(seq) % 3)]
    codons = [coding[i:i+3] for i in range(0, len(coding), 3)]
    valid = [codon for codon in codons if set(codon) <= set("ACGT")]
    counts = Counter(valid)
    total = len(valid)
    rows = [{"codon": codon, "count": counts.get(codon, 0),
             "frequency_per_thousand": round(counts.get(codon, 0) / total * 1000, 2) if total else 0}
            for codon in sorted(_STANDARD_CODONS)]
    if len(coding) != len(seq):
        warnings.append(f"Ignored {len(seq) - len(coding)} trailing base(s) not forming a complete codon.")
    if len(valid) != len(codons):
        warnings.append("Codons containing ambiguous nucleotide symbols were excluded.")
    return {"codon_count": total, "excluded_codons": len(codons)-total,
            "codons": rows, "warnings": warnings}


_STANDARD_CODONS = {
    a+b+c for a in "TCAG" for b in "TCAG" for c in "TCAG"
}
