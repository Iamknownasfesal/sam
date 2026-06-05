#[test_only]
module sam::metadata_tests;

use sam::{btc, sam_coin_metadata};
use sui::test_scenario as ts;
use std::unit_test::{assert_eq, destroy};

#[test]
fun test_end_to_end() {
    let sender = @0x0;
    let mut scenario = ts::begin(sender);

    let (currency, treasury_cap, metadata_cap) = btc::new_currency_for_test(scenario.ctx());
    let sam_metadata = sam_coin_metadata::new(&currency);

    assert_eq!(sam_metadata.name(), currency.name());
    assert_eq!(sam_metadata.symbol(), currency.symbol());
    assert_eq!(sam_metadata.description(), currency.description());
    assert_eq!(sam_metadata.icon_url(), currency.icon_url());
    assert_eq!(sam_metadata.decimals(), currency.decimals());

    destroy(currency);
    destroy(treasury_cap);
    destroy(metadata_cap);
    destroy(sam_metadata);
    scenario.end();
}
