#[test_only]
module sam::metadata_tests;

use sam::{btc::{Self, BTC}, sam_coin_metadata};
use sui::{coin::CoinMetadata, test_scenario as ts, test_utils::{assert_eq, destroy}};

#[test]
fun test_end_to_end() {
    let sender = @0x0;
    let mut scenario = ts::begin(sender);

    btc::init_for_test(scenario.ctx());

    scenario.next_tx(sender);

    let coin_metadata = scenario.take_shared<CoinMetadata<BTC>>();
    let sam_metadata = sam_coin_metadata::new(&coin_metadata);

    assert_eq(sam_metadata.name(), coin_metadata.get_name());
    assert_eq(sam_metadata.symbol(), coin_metadata.get_symbol());
    assert_eq(sam_metadata.description(), coin_metadata.get_description());
    assert_eq(sam_metadata.icon_url(), coin_metadata.get_icon_url());

    destroy(coin_metadata);
    destroy(sam_metadata);
    scenario.end();
}
