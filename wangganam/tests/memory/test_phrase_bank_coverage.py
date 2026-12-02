from __future__ import annotations

from wangganam.memory.codebook import CODE_VALUES
from wangganam.memory.phrase_bank import PHRASE_BANK, context_render


def test_phrase_bank_has_one_to_one_coverage_with_codebook() -> None:
    assert set(PHRASE_BANK) == set(CODE_VALUES)
    for label, codes in CODE_VALUES.items():
        assert set(PHRASE_BANK[label]) == codes
        for code in codes:
            assert context_render(label, code) == PHRASE_BANK[label][code]
