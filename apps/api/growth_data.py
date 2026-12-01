"""Editorial growth points transcribed from dated primary-source announcements."""
GROWTH = (
    ("Scrapingdog", "Jaipur", "Data infrastructure", "https://www.scrapingdog.com/about/", "Scrapingdog company timeline", (
        ("2020-04", "Product", "Scrapingdog launched its first public website and MVP.", None, None),
        ("2023-08-12", "Customers", "Reached its first 100 customers.", 100, "customers"),
        ("2023-09-28", "Monthly recurring revenue", "Reported USD 10,000 MRR.", 10000, "USD"),
        ("2024-03-02", "Customers", "Reached 200 recurring customers.", 200, "customers"),
        ("2024-03-14", "Monthly recurring revenue", "Reported USD 20,000 MRR.", 20000, "USD"),
        ("2024-05", "Hiring milestone", "Scrapingdog reports a team addition in May 2024.", None, None),
        ("2024-06", "Product", "Integrated SerpDog with Scrapingdog.", None, None),
        ("2024-08", "Product milestone", "Scrapingdog redesigned its website.", None, None),
        ("2024-10", "Monthly revenue threshold", "Scrapingdog reports surpassing USD 40,000 in monthly revenue.", 40000, "USD"),
        ("2025-04", "Monthly revenue threshold", "Scrapingdog reports passing USD 50,000 in monthly revenue.", 50000, "USD"),
        ("2025-08", "Annual recurring revenue", "Reported USD 1 million ARR.", 1000000, "USD"),
        ("2025-12", "Annual recurring revenue", "Reported USD 2 million ARR.", 2000000, "USD"),
    )),
    ("WoodenStreet", "Jaipur", "Furniture", "https://www.woodenstreet.com/about-us", "WoodenStreet company timeline", (
        ("2015-06", "Product", "Started the WoodenStreet custom-furniture website.", None, None),
        ("2017", "Product", "Launched Android and iOS apps.", None, None),
        ("2017", "Team size milestone (lower bound)", "Reported a team of 100 or more.", 100, "employees"),
        ("2018", "Team size milestone (lower bound)", "Reported a team of 300 or more.", 300, "employees"),
        ("2021", "Team size milestone (lower bound)", "Reported a team of 450 or more.", 450, "employees"),
        ("2022", "Team size milestone (lower bound)", "Reported a team of 900 or more.", 900, "employees"),
        ("2022", "Funding", "Reports a USD 30 million Series B led by WestBridge Capital.", 30000000, "USD"),
        ("2023", "Team size milestone (lower bound)", "Reported a team of over 1,200.", 1200, "employees"),
        ("2023", "Product", "Launched its Earthy Threads furnishing brand.", None, None),
    )),
    ("WoodenStreet", "Jaipur", "Furniture", "https://www.woodenstreet.com/investor-relations", "WoodenStreet investor relations", (
        ("2018", "Funding", "Wooden Street secured USD 1 million in seed capital from RVCF.", 1000000, "USD",
         {"investors": ["RVCF"]}),
        ("2020", "Funding", "Wooden Street reported a USD 3 million Series A with IAN.", 3000000, "USD",
         {"investors": ["Indian Angel Network"]}),
        ("2022", "Funding", "Wooden Street secured a USD 30 million Series B from WestBridge Capital.", 30000000, "USD",
         {"lead_investors": ["WestBridge Capital"]}),
    )),
    ("WoodenStreet", "Jaipur", "Furniture",
     "https://inc42.com/buzz/d2c-furniture-startup-wooden-street-secures-30-mn-to-add-new-category-offerings/",
     "Inc42 coverage of WoodenStreet Series B", (
        ("2022-04-27", "Funding", "Wooden Street's USD 30 million Series B led by WestBridge Capital was reported on 27 April 2022. The closing date was not stated.", 30000000, "USD",
         {"lead_investors": ["WestBridge Capital"], "date_basis": "announcement_coverage"}),
    )),
    ("Minimalist", "Jaipur", "Consumer skincare", "https://www.hul.co.in/news/press-releases/2025/hul-to-acquire-premium-beauty-brand-minimalist/", "Hindustan Unilever acquisition announcement", (
        ("2020", "Founding", "Mohit Yadav and Rahul Yadav founded Minimalist.", None, None),
        ("2025-01-22", "Acquisition announcement", "Hindustan Unilever announced a definitive agreement to acquire Minimalist.", None, None),
    )),
    ("CarDekho", "Jaipur", "Automotive technology", "https://www.cardekho.com/info/about_us", "CarDekho company overview", (
        ("2008", "Product", "CarDekho.com went live.", None, None),
    )),
    ("CarDekho", "Jaipur", "Automotive technology", "https://leapfroginvest.com/press-release/cardekho-raises-250mn-in-pre-ipo-round-reaches-unicorn-status-with-1-2bn-valuation-2/", "LeapFrog Investments funding announcement", (
        ("2013", "Funding", "Sequoia Capital India led the Series A round.", None, None),
        ("2018", "Funding", "Sequoia Capital India led the Series C round.", None, None),
        ("2021-10-13", "Funding", "Announced a USD 250 million pre-IPO round, including equity and debt.", 250000000, "USD",
         {"date_basis": "announced", "lead_investors": ["LeapFrog Investments"],
          "investors": ["Canyon Partners", "Mirae Asset", "Franklin Templeton", "Harbor Spring Capital",
                        "Sequoia Capital India", "Sunley House"]}),
        ("2021-10-13", "Valuation", "CarDekho's post-round valuation was USD 1.2 billion in the announcement.", 1200000000, "USD"),
    )),
    ("WiJungle", "Jaipur", "Cybersecurity", "https://www.wijungle.com/about", "WiJungle company history", (
        ("2014", "Founding", "Started as a free Wi-Fi service.", None, None),
        ("2017", "Product", "Pivoted to cybersecurity.", None, None),
        ("2019", "Recognition", "Received a Frost & Sullivan product innovation award in cybersecurity.", None, None),
    )),
    ("Getepay", "Jaipur", "Payments", "https://getepay.in/about/", "Getepay company history", (
        ("2016", "Founding", "Futuretek Commerce LLP was founded.", None, None),
        ("2019", "Product", "Launched the Getepay platform.", None, None),
        ("2021", "Merchant milestone (lower bound)", "Reported at least 100,000 merchants.", 100000, "merchants"),
        ("2022", "Regulatory milestone", "Received in-principle RBI approval to act as a payment aggregator.", None, None),
        ("2023", "Merchant milestone (lower bound)", "Reported at least 500,000 merchants.", 500000, "merchants"),
        ("2024", "Merchant milestone (lower bound)", "Reported at least 1.5 million merchants.", 1500000, "merchants"),
    )),
)

GROWTH_FOUNDERS = {
    "WoodenStreet": ("Lokendra Ranawat", "Virendra Ranawat", "Dinesh Pratap Singh", "Vikas Baheti"),
    "Minimalist": ("Mohit Yadav", "Rahul Yadav"),
}
