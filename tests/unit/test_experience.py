from datetime import date

from backend.services.experience import extract_experience_years

D = date(2026, 12, 17)


def test_fresher_degree_years_do_not_count():
    t = "Name: Rahul\nAge: 22\nEducation\nB.Tech CSE 2019 - 2023\nSkills\nPython"
    assert extract_experience_years(t, today=D) == 0.0


def test_school_and_college_ignored_job_counted():
    t = "Education\n10th 2015-2016\n12th 2016-2018\nB.Tech 2018-2022\nExperience\nTCS, Engineer, Jul 2022 - Present"
    assert extract_experience_years(t, today=D) == 4.5  # Jul 2022..Dec 2026 inclusive = 54 months


def test_explicit_statement_wins_and_age_ignored():
    assert extract_experience_years("Software Engineer with 3+ years of experience in React. Age: 27", today=D) == 3.0


def test_internship_months():
    t = "Internships\nData Intern, Jun 2024 - Aug 2024"
    assert extract_experience_years(t, today=D) == 0.3  # 3 months = 0.25, rounded half-up


def test_overlapping_jobs_merged():
    t = "Work Experience\nA Corp Jan 2021 - Dec 2022\nB Corp (part-time) Jan 2022 - Dec 2023"
    assert extract_experience_years(t, today=D) == 3.0


def test_dob_and_aged_ignored():
    t = "Personal Details\nDOB: 14/03/2001\naged 21 years\n22 yrs"
    assert extract_experience_years(t, today=D) == 0.0


def test_no_headings_uses_explicit_only():
    assert extract_experience_years("Rahul 2019 2023 python developer 2020-2024", today=D) == 0.0


def test_company_word_before_year_range():
    t = "Experience\nTCS 2022 - present\nA Corp 2019 - 2020"
    assert extract_experience_years(t, today=D) == 7.0  # 2019..2020 (24) + 2022..Dec 2026 (60) = 84 months


def test_markdown_headings_and_numeric_months():
    t = "# Rahul\n## Education\nB.Tech 2019 - 2023\n## Experience\n**Analyst**, Acme, 06/2024 - present\n## Skills\nSQL 2020 - 2021"
    assert extract_experience_years(t, today=D) == 2.6  # Jun 2024..Dec 2026 = 31 months
