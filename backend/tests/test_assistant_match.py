"""Finding the tender or product someone means, as spoken or typed."""
import pytest

from app.services.assistant_match import match_names, match_references

ITEMS = {
    "pred": ["Prednisolone BP 2024 / BP 2025"],
    "prednisone": ["Prednisone USP 47"],
    "methyl": ["Methylprednisolone USP 42"],
    "lac100": ["Lactose (100 mesh) BP 2024 / BP 2025 (Appen. XVI, B)"],
    "lac200": ["Lactose (200mesh) BP 2024/BP 2025 (Appen. XVI, B)"],
    "cipro": ["Ciprofloxacin Hydrochloride USP 47/USP 48"],
}
TENDERS = [
    ("a", "SPMC/01/2026", "SPMC"), ("b", "SPMC/02/2025", "SPMC"), ("c", "SPMC/03/2025", "SPMC"),
    ("d", "SPMC/03/2026", "SPMC"), ("e", "PVT/03/2026", "Harbour Pharma raw materials"),
]


def test_exact_product_excludes_lookalike_medicines():
    assert match_names("prednisolone", ITEMS) == ({"pred"}, True)
    assert match_names("Prednisone", ITEMS) == ({"prednisone"}, True)


@pytest.mark.parametrize("said", ["prednisolon", "pred nisolone", "prednisalone"])
def test_misspelt_or_misheard_product_is_found_but_not_exact(said):
    keys, exact = match_names(said, ITEMS)
    assert "pred" in keys and "methyl" not in keys and not exact


def test_grade_numbers_must_match():
    assert match_names("lactose 200 mesh", ITEMS) == ({"lac200"}, True)
    assert match_names("lactos 200 mesh", ITEMS)[0] == {"lac200"}


def test_several_products_can_fit():
    assert match_names("lactose", ITEMS) == ({"lac100", "lac200"}, True)


def test_short_forms_match():
    assert match_names("ciprofloxacin HCl", ITEMS) == ({"cipro"}, True)
    assert match_names("cipro", ITEMS)[0] == {"cipro"}


def test_unknown_product_matches_nothing():
    assert match_names("paracetamol", ITEMS) == (set(), False)
    assert match_names("  ", ITEMS) == (set(), False)


@pytest.mark.parametrize("said", ["SPMC 3 2026", "SPMC/03/2026", "spmc 03-2026", "SPMC 3 of 26", "s p m c 3 2026"])
def test_tender_reference_as_spoken(said):
    assert match_references(said, TENDERS) == ["d"]


def test_reference_without_a_year_can_be_several():
    assert match_references("SPMC 3", TENDERS) == ["c", "d"]


def test_missing_tender_is_not_swapped_for_another():
    assert match_references("SPMC 9 2026", TENDERS) == []


def test_tender_found_by_client_name():
    assert match_references("harbour pharma", TENDERS) == ["e"]


def test_number_match_from_another_authority_is_refused():
    assert match_references("DHS 3 2026", TENDERS) == []
    assert match_references("harbour pharma 3 2026", TENDERS) == ["e"]
    assert match_references("tender 3 2026", TENDERS) == ["d", "e"]
