#[allow(unused_mut_ref)]
module sam::state_inner_tests;

use interest_math::fixed18::{Self, Fixed18};
use sam::{
    btc::BTC,
    event_wrapper::Event,
    ptr,
    sam_btc::{Self, SAM_BTC},
    sam_errors as errors,
    sam_events,
    state_inner::{Self, SamStateV1}
};
use std::{type_name, unit_test::{destroy, assert_eq}};
use sui::{
    balance::{Self, Balance},
    coin::{Self, TreasuryCap},
    event,
    test_scenario::{Self as ts, Scenario}
};

const ADMIN: address = @0xa11ce;

public struct Dapp {
    scenario: Option<Scenario>,
    state: Option<SamStateV1<BTC, SAM_BTC>>,
}

public struct DappWithAdapters {
    scenario: Option<Scenario>,
    state: Option<SamStateV1<BTC, SAM_BTC>>,
    protocol_a_adapter: Option<ProtocolAAdapter>,
    protocol_b_adapter: Option<ProtocolBAdapter>,
}

public struct ProtocolAAdapter has key, store {
    id: UID,
    balance: Balance<BTC>,
    apr: Fixed18,
    available: Fixed18,
}

public struct ProtocolBAdapter has key, store {
    id: UID,
    balance: Balance<BTC>,
    apr: Fixed18,
    available: Fixed18,
}

public struct ProtocolA has drop {}
public struct ProtocolB has drop {}
public struct ProtocolC has drop {}

#[test]
fun test_new_sam_state() {
    let mut dapp = deploy();

    dapp.tx!(|state, _| {
        assert_eq!(state.available_liquidity(), fixed18::zero());
        assert_eq!(state.deployed_liquidity(), fixed18::zero());
        assert_eq!(state.total_coin_in(), 0);
        assert_eq!(state.balance(), 0);
        assert_eq!(state.paused(), false);
        assert_eq!(state.exchange_rate().sam(), 0);
        assert_eq!(state.exchange_rate().coin_in(), 0);
        assert_eq!(state.fee_config().deposit().value(), 0);
        assert_eq!(state.fee_config().withdraw().value(), 0);
        assert_eq!(state.fee_config().protocol().value(), 0);
        assert_eq!(state.get_metadata().decimals(), 9);
        assert_eq!(state.get_metadata().name(), b"samBTC".to_string());
        assert_eq!(state.get_metadata().symbol(), b"samBTC".to_string());
        assert_eq!(state.get_registry().length(), 0);
    });

    dapp.end();
}

#[test]
fun test_deposit_into_protocol() {
    let mut dapp = deploy_with_adapters();

    dapp.tx_with_adapters!(|state, _, _, scenario| {
        let coin = state.deposit(
            coin::mint_for_testing(1_000_000_000, scenario.ctx()),
            scenario.ctx(),
        );

        assert_eq!(coin.value(), 1_000_000_000);
        assert_eq!(state.balance(), 1_000_000_000);
        assert_eq!(state.available_liquidity().to_u64(9), 1_000_000_000);
        assert_eq!(state.deployed_liquidity(), fixed18::zero());
        assert_eq!(state.total_coin_in(), 1_000_000_000);

        coin.burn_for_testing();
    });

    dapp.end_with_adapters();
}

#[test]
fun test_idle_withdraw_from_protocol() {
    let mut dapp = deploy_with_adapters();

    dapp.tx_with_adapters!(|state, _, _, scenario| {
        let sam_coin = state.deposit(
            coin::mint_for_testing(1_000_000_000, scenario.ctx()),
            scenario.ctx(),
        );

        let mut protocol_request = ptr::request<BTC>();
        let registry = state.mut_registry();

        registry.approve_request(
            &mut protocol_request,
            ProtocolA {},
            fixed18::zero(),
            fixed18::u64_to_fixed18(1_000_000_000_000, 9),
            fixed18::zero(),
            balance::zero(),
        );

        registry.approve_request(
            &mut protocol_request,
            ProtocolB {},
            fixed18::zero(),
            fixed18::u64_to_fixed18(1_000_000_000_000, 9),
            fixed18::zero(),
            balance::zero(),
        );

        let liquidity = state.consume_protocol_earnings(protocol_request);

        let (coin, requests, reclaims) = state.withdraw(sam_coin, liquidity, scenario.ctx());
        reclaims.destroy_empty();

        assert_eq!(coin.value(), 1_000_000_000);
        assert_eq!(requests.length(), 0);

        requests.destroy_empty();
        coin.destroy_for_testing();
    });

    dapp.end_with_adapters();
}

#[test]
fun test_rebalance() {
    let mut dapp = deploy_with_adapters();

    dapp.tx_with_adapters!(|state, _, _, scenario| {
        let sam_coin = state.deposit(
            coin::mint_for_testing(1_000_000_000, scenario.ctx()),
            scenario.ctx(),
        );

        sam_coin.burn_for_testing();
    });

    dapp.tx_with_adapters!(|state, protocol_a_adapter, protocol_b_adapter, scenario| {
        let from_protocols = vector[option::none(), option::none()];
        let to_protocols = vector[
            option::some(type_name::with_defining_ids<ProtocolA>()),
            option::some(type_name::with_defining_ids<ProtocolB>()),
        ];
        let amounts = vector[500_000_000, 300_000_000];

        let mut requests = state.rebalance(from_protocols, to_protocols, amounts, scenario.ctx());

        let allocation_b = state.allocate_to_protocol(requests.pop_back(), ProtocolB {});
        let allocation_a = state.allocate_to_protocol(requests.pop_back(), ProtocolA {});

        assert_eq!(allocation_a.value(), 500_000_000);
        assert_eq!(allocation_b.value(), 300_000_000);

        protocol_a_adapter.balance.join(allocation_a);
        protocol_b_adapter.balance.join(allocation_b);

        protocol_a_adapter.available =
            protocol_a_adapter
                .available
                .add(
                    fixed18::u64_to_fixed18(500_000_000, 9),
                );

        protocol_b_adapter.available =
            protocol_b_adapter
                .available
                .add(
                    fixed18::u64_to_fixed18(300_000_000, 9),
                );

        requests.destroy_empty();
    });

    dapp.end_with_adapters();
}

// Deposit, deploy `a`/`b` into protocols A/B, then approve both with the given APRs and run
// `rebalance_optimal`. Returns the request vector for inspection (caller must settle/destroy them).
macro fun deployed_then_optimal(
    $state: &mut SamStateV1<BTC, SAM_BTC>,
    $a_adapter: &mut ProtocolAAdapter,
    $b_adapter: &mut ProtocolBAdapter,
    $scenario: &mut Scenario,
    $deposit: u64,
    $a: u64,
    $b: u64,
    $apr_a: Fixed18,
    $apr_b: Fixed18,
): vector<sam::rbr::RebalanceRequest<BTC, SAM_BTC>> {
    let state = $state;
    let a_adapter = $a_adapter;
    let b_adapter = $b_adapter;
    let scenario = $scenario;

    let sam_coin = state.deposit(coin::mint_for_testing($deposit, scenario.ctx()), scenario.ctx());
    sam_coin.burn_for_testing();

    // Deploy the initial positions into A and B from idle.
    if ($a + $b > 0) {
        let from = vector[option::none(), option::none()];
        let to = vector[
            option::some(type_name::with_defining_ids<ProtocolA>()),
            option::some(type_name::with_defining_ids<ProtocolB>()),
        ];
        let mut deploy = state.rebalance(from, to, vector[$a, $b], scenario.ctx());
        let bal_b = state.allocate_to_protocol(deploy.pop_back(), ProtocolB {});
        let bal_a = state.allocate_to_protocol(deploy.pop_back(), ProtocolA {});
        a_adapter.available = a_adapter.available.add(fixed18::u64_to_fixed18($a, 9));
        b_adapter.available = b_adapter.available.add(fixed18::u64_to_fixed18($b, 9));
        a_adapter.balance.join(bal_a);
        b_adapter.balance.join(bal_b);
        deploy.destroy_empty();
    };

    // Approve both protocols with the test APRs and their current deployed amounts.
    let mut ptr = ptr::request<BTC>();
    let registry = state.mut_registry();
    registry.approve_request(&mut ptr, ProtocolA {}, a_adapter.available, fixed18::u64_to_fixed18(1_000_000_000_000, 9), $apr_a, balance::zero());
    registry.approve_request(&mut ptr, ProtocolB {}, b_adapter.available, fixed18::u64_to_fixed18(1_000_000_000_000, 9), $apr_b, balance::zero());
    let liquidity = state.consume_protocol_earnings(ptr);
    state.rebalance_optimal(&liquidity, scenario.ctx())
}

// Same as `deployed_then_optimal` but with explicit per-protocol reserve `depth` so tests can exercise
// the depth cap (target <= max_depth_bps * depth). The default `max_depth_bps` is 50%.
macro fun deployed_then_optimal_depth(
    $state: &mut SamStateV1<BTC, SAM_BTC>,
    $a_adapter: &mut ProtocolAAdapter,
    $b_adapter: &mut ProtocolBAdapter,
    $scenario: &mut Scenario,
    $deposit: u64,
    $a: u64,
    $b: u64,
    $apr_a: Fixed18,
    $apr_b: Fixed18,
    $depth_a: Fixed18,
    $depth_b: Fixed18,
): vector<sam::rbr::RebalanceRequest<BTC, SAM_BTC>> {
    let state = $state;
    let a_adapter = $a_adapter;
    let b_adapter = $b_adapter;
    let scenario = $scenario;

    let sam_coin = state.deposit(coin::mint_for_testing($deposit, scenario.ctx()), scenario.ctx());
    sam_coin.burn_for_testing();

    if ($a + $b > 0) {
        let from = vector[option::none(), option::none()];
        let to = vector[
            option::some(type_name::with_defining_ids<ProtocolA>()),
            option::some(type_name::with_defining_ids<ProtocolB>()),
        ];
        let mut deploy = state.rebalance(from, to, vector[$a, $b], scenario.ctx());
        let bal_b = state.allocate_to_protocol(deploy.pop_back(), ProtocolB {});
        let bal_a = state.allocate_to_protocol(deploy.pop_back(), ProtocolA {});
        a_adapter.available = a_adapter.available.add(fixed18::u64_to_fixed18($a, 9));
        b_adapter.available = b_adapter.available.add(fixed18::u64_to_fixed18($b, 9));
        a_adapter.balance.join(bal_a);
        b_adapter.balance.join(bal_b);
        deploy.destroy_empty();
    };

    let mut ptr = ptr::request<BTC>();
    let registry = state.mut_registry();
    registry.approve_request(&mut ptr, ProtocolA {}, a_adapter.available, $depth_a, $apr_a, balance::zero());
    registry.approve_request(&mut ptr, ProtocolB {}, b_adapter.available, $depth_b, $apr_b, balance::zero());
    let liquidity = state.consume_protocol_earnings(ptr);
    state.rebalance_optimal(&liquidity, scenario.ctx())
}

#[test]
// An on-target `rebalance_optimal` produces no requests and emits no Rebalance event, so keeper pokes
// and deposit_and_rebalance calls between drifts do not pollute the indexed activity feed.
fun test_rebalance_optimal_on_target_emits_no_event() {
    let mut dapp = deploy_with_adapters();

    dapp.tx_with_adapters!(|state, a_adapter, b_adapter, scenario| {
        // 5% idle buffer kept, the rest already split per the equal APR weights: nothing to move.
        let requests = deployed_then_optimal!(
            state, a_adapter, b_adapter, scenario,
            1_000_000_000, 475_000_000, 475_000_000,
            fixed18::u64_to_fixed18(1, 0),
            fixed18::u64_to_fixed18(1, 0),
        );

        assert_eq!(requests.length(), 0);
        // Only the helper's manual deploy emitted a Rebalance; the on-target optimal pass stayed silent.
        assert_eq!(event::events_by_type<Event<sam_events::Rebalance>>().length(), 1);

        requests.destroy_empty();
    });

    dapp.end_with_adapters();
}

#[test]
// Full de-risk: with idle_buffer_bps = 10_000 the managed pool computes to zero (buffer >= total), but
// funds are still deployed, so rebalance_optimal must fall through the pool == 0 guard and reclaim every
// deployed position back into idle (source -> none) rather than silently no-op'ing.
fun test_rebalance_optimal_full_derisk_reclaims_all() {
    let mut dapp = deploy_with_adapters();

    dapp.tx_with_adapters!(|state, a_adapter, b_adapter, scenario| {
        let sam_coin = state.deposit(
            coin::mint_for_testing(1_000_000_000, scenario.ctx()),
            scenario.ctx(),
        );
        sam_coin.burn_for_testing();

        // Deploy 475M into each of A and B (the default 5% idle buffer).
        let from = vector[option::none(), option::none()];
        let to = vector[
            option::some(type_name::with_defining_ids<ProtocolA>()),
            option::some(type_name::with_defining_ids<ProtocolB>()),
        ];
        let mut deploy = state.rebalance(from, to, vector[475_000_000, 475_000_000], scenario.ctx());
        b_adapter.balance.join(state.allocate_to_protocol(deploy.pop_back(), ProtocolB {}));
        a_adapter.balance.join(state.allocate_to_protocol(deploy.pop_back(), ProtocolA {}));
        a_adapter.available = fixed18::u64_to_fixed18(475_000_000, 9);
        b_adapter.available = fixed18::u64_to_fixed18(475_000_000, 9);
        deploy.destroy_empty();

        // Pull the idle buffer to 100%: every protocol target becomes zero.
        state.set_allocation_config(10_000, 7_000, 5_000);

        let mut ptr = ptr::request<BTC>();
        let registry = state.mut_registry();
        registry.approve_request(&mut ptr, ProtocolA {}, a_adapter.available, fixed18::u64_to_fixed18(1_000_000_000_000, 9), fixed18::zero(), balance::zero());
        registry.approve_request(&mut ptr, ProtocolB {}, b_adapter.available, fixed18::u64_to_fixed18(1_000_000_000_000, 9), fixed18::zero(), balance::zero());
        let liquidity = state.consume_protocol_earnings(ptr);

        let mut requests = state.rebalance_optimal(&liquidity, scenario.ctx());

        // Every request is a reclaim into idle; together they drain both protocols.
        let mut reclaimed = 0;
        while (!requests.is_empty()) {
            let mut req = requests.pop_back();
            assert_eq!(req.to_witness().is_none(), true);
            let from = *req.from_witness().borrow();
            let amt = req.amount();
            reclaimed = reclaimed + amt;
            if (from == type_name::with_defining_ids<ProtocolA>()) {
                req.fill(a_adapter.balance.split(amt), ProtocolA {});
            } else {
                req.fill(b_adapter.balance.split(amt), ProtocolB {});
            };
            state.reclaim_from_protocol(req);
        };
        requests.destroy_empty();

        // 950M deployed reclaimed back to the 50M idle => the full 1e9 is liquid again.
        assert_eq!(reclaimed, 950_000_000);
        assert_eq!(state.balance(), 1_000_000_000);
        assert_eq!(state.deployed_liquidity().to_u64(9), 0);
    });

    dapp.end_with_adapters();
}

#[test]
// Depth cap binds: A has the higher APR but a shallow reserve, so its target is capped at
// max_depth_bps (50%) of its depth, below both its APR-weighted want and the exposure cap.
fun test_rebalance_optimal_depth_cap_binds() {
    let mut dapp = deploy_with_adapters();

    dapp.tx_with_adapters!(|state, a_adapter, b_adapter, scenario| {
        let mut requests = deployed_then_optimal_depth!(
            state, a_adapter, b_adapter, scenario,
            1_000_000_000, 0, 0,
            fixed18::u64_to_fixed18(3, 0), // A apr 3 (higher)
            fixed18::u64_to_fixed18(1, 0), // B apr 1
            fixed18::u64_to_fixed18(200_000_000, 9), // A depth -> cap 100M
            fixed18::u64_to_fixed18(1_000_000_000_000, 9), // B depth huge (uncapped)
        );

        assert_eq!(requests.length(), 2);
        let mut req_b = requests.pop_back();
        let mut req_a = requests.pop_back();
        requests.destroy_empty();

        // A is capped at 50% of its 200M depth = 100M (vs ~712.5M want and the 665M exposure cap).
        assert_eq!(*req_a.to_witness().borrow(), type_name::with_defining_ids<ProtocolA>());
        assert_eq!(req_a.amount(), 100_000_000);
        // B is uncapped: its floored weight ~= 238.1M (just above the bare 1/4 of the 950M pool).
        assert_eq!(*req_b.to_witness().borrow(), type_name::with_defining_ids<ProtocolB>());
        assert_eq!(req_b.amount() > 238_000_000 && req_b.amount() < 239_000_000, true);

        state.allocate_to_protocol(req_a, ProtocolA {}).destroy_for_testing();
        state.allocate_to_protocol(req_b, ProtocolB {}).destroy_for_testing();
    });

    dapp.end_with_adapters();
}

#[test]
// A reserve reporting zero withdrawable cash gets no allocation, even with the higher APR: its depth
// cap is zero. B still takes only its APR-weighted share; the rest stays idle.
fun test_rebalance_optimal_zero_depth_skips_protocol() {
    let mut dapp = deploy_with_adapters();

    dapp.tx_with_adapters!(|state, a_adapter, b_adapter, scenario| {
        let mut requests = deployed_then_optimal_depth!(
            state, a_adapter, b_adapter, scenario,
            1_000_000_000, 0, 0,
            fixed18::u64_to_fixed18(3, 0), // A apr 3 (higher)
            fixed18::u64_to_fixed18(1, 0), // B apr 1
            fixed18::zero(), // A depth 0 -> cap 0 -> skipped
            fixed18::u64_to_fixed18(1_000_000_000_000, 9), // B depth huge
        );

        // Only B is funded; A is skipped entirely.
        assert_eq!(requests.length(), 1);
        let req_b = requests.pop_back();
        requests.destroy_empty();
        assert_eq!(*req_b.to_witness().borrow(), type_name::with_defining_ids<ProtocolB>());

        state.allocate_to_protocol(req_b, ProtocolB {}).destroy_for_testing();
    });

    dapp.end_with_adapters();
}

#[test]
// A is deployed well above its depth cap (its reserve cash shrank), so the cap turns A into an
// over-target source: the rebalance moves A's excess toward B's deficit, divesting the over-deep
// position rather than adding to it.
fun test_rebalance_optimal_depth_cap_divests_over_deep() {
    let mut dapp = deploy_with_adapters();

    dapp.tx_with_adapters!(|state, a_adapter, b_adapter, scenario| {
        let mut requests = deployed_then_optimal_depth!(
            state, a_adapter, b_adapter, scenario,
            1_000_000_000, 600_000_000, 1_000_000,
            fixed18::u64_to_fixed18(1, 0), // A apr 1 (low)
            fixed18::u64_to_fixed18(3, 0), // B apr 3 (high -> under target)
            fixed18::u64_to_fixed18(200_000_000, 9), // A depth -> cap 100M (A holds 600M, over)
            fixed18::u64_to_fixed18(1_000_000_000_000, 9), // B depth huge
        );

        let mut saw_move_from_a = false;
        while (!requests.is_empty()) {
            let mut req = requests.pop_back();
            if (
                req.from_witness().is_some()
                && *req.from_witness().borrow() == type_name::with_defining_ids<ProtocolA>()
            ) {
                saw_move_from_a = true;
                let amt = req.amount();
                req.fill(a_adapter.balance.split(amt), ProtocolA {});
            };
            if (req.to_witness().is_none()) {
                state.reclaim_from_protocol(req);
            } else {
                let to = *req.to_witness().borrow();
                if (to == type_name::with_defining_ids<ProtocolA>()) {
                    a_adapter.balance.join(state.allocate_to_protocol(req, ProtocolA {}));
                } else {
                    b_adapter.balance.join(state.allocate_to_protocol(req, ProtocolB {}));
                };
            };
        };
        requests.destroy_empty();

        assert_eq!(saw_move_from_a, true);
    });

    dapp.end_with_adapters();
}

#[test]
// No funds deployed yet: rebalance_optimal deploys idle from None into both protocols, weighted by APR
// (the higher-APR protocol gets the larger share), keeping the 5% idle buffer.
fun test_rebalance_optimal_deploys_idle_by_apr() {
    let mut dapp = deploy_with_adapters();

    dapp.tx_with_adapters!(|state, a_adapter, b_adapter, scenario| {
        let mut requests = deployed_then_optimal!(
            state, a_adapter, b_adapter, scenario,
            1_000_000_000, 0, 0,
            fixed18::u64_to_fixed18(3, 0), // A apr 3
            fixed18::u64_to_fixed18(1, 0), // B apr 1
        );

        assert_eq!(requests.length(), 2);
        // Pushed in protocol order: A first (higher apr), then B.
        let mut req_b = requests.pop_back();
        let mut req_a = requests.pop_back();
        requests.destroy_empty();

        assert_eq!(req_a.from_witness().is_none(), true);
        assert_eq!(*req_a.to_witness().borrow(), type_name::with_defining_ids<ProtocolA>());
        assert_eq!(req_b.from_witness().is_none(), true);
        assert_eq!(*req_b.to_witness().borrow(), type_name::with_defining_ids<ProtocolB>());

        // A (apr 3) has the larger share but is capped at max_exposure (70% of the 950M pool = 665M);
        // B takes its floored weight ((1 + 0.005) / 4.010 of the 950M pool ~= 238.1M, just above the bare
        // 1/4 because of the bootstrap floor). The rest stays idle because of the cap.
        let amt_a = req_a.amount();
        let amt_b = req_b.amount();
        assert_eq!(amt_a, 665_000_000); // capped
        assert_eq!(amt_b > 238_000_000 && amt_b < 239_000_000, true);
        assert_eq!(amt_a + amt_b <= 950_000_000, true);

        let bal_a = state.allocate_to_protocol(req_a, ProtocolA {});
        let bal_b = state.allocate_to_protocol(req_b, ProtocolB {});
        bal_a.destroy_for_testing();
        bal_b.destroy_for_testing();
    });

    dapp.end_with_adapters();
}

#[test]
// A freshly registered protocol whose APR has not been learned yet (still zero) must not be locked out
// of allocation once the others have positive APR: the bootstrap floor gives it a small share so it can
// acquire a position and learn its real rate, instead of being stranded at zero forever.
fun test_rebalance_optimal_bootstraps_zero_apr() {
    let mut dapp = deploy_with_adapters();

    dapp.tx_with_adapters!(|state, a_adapter, b_adapter, scenario| {
        let mut requests = deployed_then_optimal!(
            state, a_adapter, b_adapter, scenario,
            1_000_000_000, 0, 0,
            fixed18::u64_to_fixed18(3, 0), // A apr 3
            fixed18::zero(), // B apr 0 (fresh / unmeasured)
        );

        assert_eq!(requests.length(), 2);
        let req_b = requests.pop_back();
        let req_a = requests.pop_back();
        requests.destroy_empty();

        // B, despite apr 0, still gets a small floored share (0.005 / 3.010 of the 950M pool ~= 1.58M)
        // rather than zero; A takes the rest, capped at the 665M exposure cap.
        assert_eq!(*req_a.to_witness().borrow(), type_name::with_defining_ids<ProtocolA>());
        assert_eq!(req_a.amount(), 665_000_000);
        assert_eq!(*req_b.to_witness().borrow(), type_name::with_defining_ids<ProtocolB>());
        assert_eq!(req_b.amount() > 1_000_000 && req_b.amount() < 2_000_000, true);

        state.allocate_to_protocol(req_a, ProtocolA {}).destroy_for_testing();
        state.allocate_to_protocol(req_b, ProtocolB {}).destroy_for_testing();
    });

    dapp.end_with_adapters();
}

#[test]
// Funds are deployed evenly but B now has the higher APR: rebalance_optimal moves liquidity directly
// from A (over target) into B (under target) with a source->sink request, no idle round-trip.
fun test_rebalance_optimal_moves_to_higher_apr() {
    let mut dapp = deploy_with_adapters();

    dapp.tx_with_adapters!(|state, a_adapter, b_adapter, scenario| {
        let mut requests = deployed_then_optimal!(
            state, a_adapter, b_adapter, scenario,
            1_000_000_000, 400_000_000, 400_000_000,
            fixed18::u64_to_fixed18(1, 0), // A apr 1 (low -> over target)
            fixed18::u64_to_fixed18(3, 0), // B apr 3 (high -> under target)
        );

        // Every request targets B (the under-target sink); at least one is a direct A->B move.
        let mut saw_move = false;
        let mut saw_deploy = false;
        while (!requests.is_empty()) {
            let mut req = requests.pop_back();
            assert_eq!(*req.to_witness().borrow(), type_name::with_defining_ids<ProtocolB>());
            if (req.from_witness().is_some()) {
                assert_eq!(*req.from_witness().borrow(), type_name::with_defining_ids<ProtocolA>());
                saw_move = true;
                // Fill from A then deposit into B.
                let amt = req.amount();
                req.fill(a_adapter.balance.split(amt), ProtocolA {});
            } else {
                saw_deploy = true;
            };
            let bal = state.allocate_to_protocol(req, ProtocolB {});
            b_adapter.balance.join(bal);
        };
        requests.destroy_empty();

        assert_eq!(saw_move, true);
        assert_eq!(saw_deploy, true);
    });

    dapp.end_with_adapters();
}

#[test]
// Idle has been drained below the buffer: rebalance_optimal reclaims from a protocol back into idle
// (a source->None request) to refill it.
fun test_rebalance_optimal_refills_buffer() {
    let mut dapp = deploy_with_adapters();

    dapp.tx_with_adapters!(|state, a_adapter, b_adapter, scenario| {
        // Deploy almost everything so idle (1e9 - 990M = 10M) sits below the 5% buffer (50M).
        let mut requests = deployed_then_optimal!(
            state, a_adapter, b_adapter, scenario,
            1_000_000_000, 495_000_000, 495_000_000,
            fixed18::u64_to_fixed18(1, 0),
            fixed18::u64_to_fixed18(1, 0),
        );

        // There must be at least one reclaim (to == None) that pulls from a protocol back to idle.
        let mut saw_reclaim = false;
        while (!requests.is_empty()) {
            let mut req = requests.pop_back();
            if (req.to_witness().is_none()) {
                saw_reclaim = true;
                let from = *req.from_witness().borrow();
                let amt = req.amount();
                // Fill from whichever protocol the reclaim sources, then reclaim to idle.
                if (from == type_name::with_defining_ids<ProtocolA>()) {
                    req.fill(a_adapter.balance.split(amt), ProtocolA {});
                } else {
                    req.fill(b_adapter.balance.split(amt), ProtocolB {});
                };
                state.reclaim_from_protocol(req);
            } else {
                // Any non-reclaim request (move/deploy) lands on a protocol; settle it.
                if (req.from_witness().is_some()) {
                    let from = *req.from_witness().borrow();
                    let amt = req.amount();
                    if (from == type_name::with_defining_ids<ProtocolA>()) {
                        req.fill(a_adapter.balance.split(amt), ProtocolA {});
                    } else {
                        req.fill(b_adapter.balance.split(amt), ProtocolB {});
                    };
                };
                let to = *req.to_witness().borrow();
                if (to == type_name::with_defining_ids<ProtocolA>()) {
                    a_adapter.balance.join(state.allocate_to_protocol(req, ProtocolA {}));
                } else {
                    b_adapter.balance.join(state.allocate_to_protocol(req, ProtocolB {}));
                };
            };
        };
        requests.destroy_empty();

        assert_eq!(saw_reclaim, true);
    });

    dapp.end_with_adapters();
}

#[test]
// A withdraw that drains idle and pulls from protocols also emits a reclaim that refills the idle buffer
// (5% of the post-withdraw total). After settling both the user requests and the reclaim, idle is back
// at the buffer.
fun test_withdraw_tops_up_buffer() {
    let mut dapp = deploy_with_adapters();

    dapp.tx_with_adapters!(|state, a_adapter, b_adapter, scenario| {
        let mut sam_coin = state.deposit(coin::mint_for_testing(1_000_000_000, scenario.ctx()), scenario.ctx());

        // Deploy 400M into each protocol, leaving 200M idle.
        let from = vector[option::none(), option::none()];
        let to = vector[
            option::some(type_name::with_defining_ids<ProtocolA>()),
            option::some(type_name::with_defining_ids<ProtocolB>()),
        ];
        let mut deploy = state.rebalance(from, to, vector[400_000_000, 400_000_000], scenario.ctx());
        let bal_b = state.allocate_to_protocol(deploy.pop_back(), ProtocolB {});
        let bal_a = state.allocate_to_protocol(deploy.pop_back(), ProtocolA {});
        a_adapter.balance.join(bal_a);
        b_adapter.balance.join(bal_b);
        a_adapter.available = fixed18::u64_to_fixed18(400_000_000, 9);
        b_adapter.available = fixed18::u64_to_fixed18(400_000_000, 9);
        deploy.destroy_empty();

        // Withdraw 300M: 200M from idle, 100M pulled from protocols. Idle hits 0, so a reclaim of 5% of
        // the 700M post-withdraw total (35M) is planned to refill the buffer.
        let mut ptr = ptr::request<BTC>();
        let registry = state.mut_registry();
        registry.approve_request(&mut ptr, ProtocolA {}, a_adapter.available, fixed18::u64_to_fixed18(1_000_000_000_000, 9), fixed18::zero(), balance::zero());
        registry.approve_request(&mut ptr, ProtocolB {}, b_adapter.available, fixed18::u64_to_fixed18(1_000_000_000_000, 9), fixed18::zero(), balance::zero());
        let liquidity = state.consume_protocol_earnings(ptr);

        let (coin, mut requests, mut reclaims) = state.withdraw(
            sam_coin.split(300_000_000, scenario.ctx()),
            liquidity,
            scenario.ctx(),
        );
        assert_eq!(coin.value(), 200_000_000); // idle portion
        assert_eq!(reclaims.length(), 1);

        // Settle the user's protocol withdrawals.
        while (!requests.is_empty()) {
            let mut req = requests.pop_back();
            let amt = req.get_coin_amount();
            let w = req.get_witness();
            if (w == type_name::with_defining_ids<ProtocolA>()) {
                req.fill(a_adapter.balance.split(amt), ProtocolA {});
            } else {
                req.fill(b_adapter.balance.split(amt), ProtocolB {});
            };
            state.consume_withdraw(req, scenario.ctx()).destroy_for_testing();
        };
        requests.destroy_empty();

        // Settle the buffer-refill reclaim: fill from the source protocol, reclaim into idle.
        let mut reclaim = reclaims.pop_back();
        let from_w = *reclaim.from_witness().borrow();
        let amt = reclaim.amount();
        assert_eq!(reclaim.to_witness().is_none(), true);
        if (from_w == type_name::with_defining_ids<ProtocolA>()) {
            reclaim.fill(a_adapter.balance.split(amt), ProtocolA {});
        } else {
            reclaim.fill(b_adapter.balance.split(amt), ProtocolB {});
        };
        state.reclaim_from_protocol(reclaim);
        reclaims.destroy_empty();

        // Idle is refilled to the 35M buffer; total is the post-withdraw 700M.
        assert_eq!(state.balance(), 35_000_000);
        assert_eq!(state.total_coin_in(), 700_000_000);

        coin.destroy_for_testing();
        sam_coin.burn_for_testing();
    });

    dapp.end_with_adapters();
}

#[test]
fun test_withdraw_after_rebalance() {
    let mut dapp = deploy_with_adapters();

    dapp.tx_with_adapters!(|state, protocol_a_adapter, protocol_b_adapter, scenario| {
        let sam_coin = state.deposit(
            coin::mint_for_testing(1_000_000_000, scenario.ctx()),
            scenario.ctx(),
        );

        let from_protocols = vector[option::none(), option::none()];
        let to_protocols = vector[
            option::some(type_name::with_defining_ids<ProtocolA>()),
            option::some(type_name::with_defining_ids<ProtocolB>()),
        ];
        let amounts = vector[500_000_000, 300_000_000];

        let mut requests = state.rebalance(from_protocols, to_protocols, amounts, scenario.ctx());

        let allocation_b = state.allocate_to_protocol(requests.pop_back(), ProtocolB {});
        let allocation_a = state.allocate_to_protocol(requests.pop_back(), ProtocolA {});

        assert_eq!(allocation_a.value(), 500_000_000);
        assert_eq!(allocation_b.value(), 300_000_000);

        protocol_a_adapter.balance.join(allocation_a);
        protocol_b_adapter.balance.join(allocation_b);

        protocol_a_adapter.available =
            protocol_a_adapter
                .available
                .add(
                    fixed18::u64_to_fixed18(500_000_000, 9),
                );

        protocol_b_adapter.available =
            protocol_b_adapter
                .available
                .add(
                    fixed18::u64_to_fixed18(300_000_000, 9),
                );

        let mut protocol_request = ptr::request<BTC>();
        let registry = state.mut_registry();

        requests.destroy_empty();

        registry.approve_request(
            &mut protocol_request,
            ProtocolA {},
            protocol_a_adapter.available,
            fixed18::u64_to_fixed18(1_000_000_000_000, 9),
            fixed18::zero(),
            balance::zero(),
        );

        registry.approve_request(
            &mut protocol_request,
            ProtocolB {},
            protocol_b_adapter.available,
            fixed18::u64_to_fixed18(1_000_000_000_000, 9),
            fixed18::zero(),
            balance::zero(),
        );

        let liquidity = state.consume_protocol_earnings(protocol_request);

        let (coin, mut requests, reclaims) = state.withdraw(sam_coin, liquidity, scenario.ctx());
        reclaims.destroy_empty();

        assert_eq!(coin.value(), 200_000_000);
        assert_eq!(requests.length(), 2);

        let mut request_b = requests.pop_back();
        assert_eq!(request_b.get_coin_amount(), 300_000_000);
        let coin_in_b = protocol_b_adapter.balance.split(request_b.get_coin_amount());
        request_b.fill(coin_in_b, ProtocolB {});
        let mut request_a = requests.pop_back();
        assert_eq!(request_a.get_coin_amount(), 500_000_000);
        let coin_in_a = protocol_a_adapter.balance.split(request_a.get_coin_amount());
        request_a.fill(coin_in_a, ProtocolA {});

        let coin_in_b = state.consume_withdraw(request_b, scenario.ctx());
        let coin_in_a = state.consume_withdraw(request_a, scenario.ctx());

        coin_in_b.destroy_for_testing();
        coin_in_a.destroy_for_testing();
        requests.destroy_empty();
        coin.destroy_for_testing();
    });

    dapp.end_with_adapters();
}

// Regression: when accumulated rounding makes the exchange rate claim 1 unit more than the protocols
// actually hold, the full withdrawal must still succeed (capped), not brick with insufficient_liquidity.
#[test]
fun test_withdraw_tolerates_rounding_drift() {
    let mut dapp = deploy_with_adapters();

    dapp.tx_with_adapters!(|state, protocol_a_adapter, protocol_b_adapter, scenario| {
        let sam_coin = state.deposit(
            coin::mint_for_testing(1_000_000_000, scenario.ctx()),
            scenario.ctx(),
        );

        let from_protocols = vector[option::none(), option::none()];
        let to_protocols = vector[
            option::some(type_name::with_defining_ids<ProtocolA>()),
            option::some(type_name::with_defining_ids<ProtocolB>()),
        ];
        let amounts = vector[500_000_000, 300_000_000];

        let mut requests = state.rebalance(from_protocols, to_protocols, amounts, scenario.ctx());
        let allocation_b = state.allocate_to_protocol(requests.pop_back(), ProtocolB {});
        let allocation_a = state.allocate_to_protocol(requests.pop_back(), ProtocolA {});
        protocol_a_adapter.balance.join(allocation_a);
        protocol_b_adapter.balance.join(allocation_b);
        requests.destroy_empty();

        // Report 1 unit LESS available for A than was deployed -> simulates the drift.
        let mut protocol_request = ptr::request<BTC>();
        let registry = state.mut_registry();
        registry.approve_request(
            &mut protocol_request,
            ProtocolA {},
            fixed18::u64_to_fixed18(499_999_999, 9),
            fixed18::u64_to_fixed18(1_000_000_000_000, 9),
            fixed18::zero(),
            balance::zero(),
        );
        registry.approve_request(
            &mut protocol_request,
            ProtocolB {},
            fixed18::u64_to_fixed18(300_000_000, 9),
            fixed18::u64_to_fixed18(1_000_000_000_000, 9),
            fixed18::zero(),
            balance::zero(),
        );
        let liquidity = state.consume_protocol_earnings(protocol_request);

        let (mut coin, mut requests, reclaims) = state.withdraw(sam_coin, liquidity, scenario.ctx());
        reclaims.destroy_empty();

        let mut req_b = requests.pop_back();
        let cb = protocol_b_adapter.balance.split(req_b.get_coin_amount());
        req_b.fill(cb, ProtocolB {});
        let mut req_a = requests.pop_back();
        let ca = protocol_a_adapter.balance.split(req_a.get_coin_amount());
        req_a.fill(ca, ProtocolA {});

        coin.join(state.consume_withdraw(req_b, scenario.ctx()));
        coin.join(state.consume_withdraw(req_a, scenario.ctx()));

        // User receives the full amount minus the single drift unit, which stays in the vault.
        assert_eq!(coin.value(), 999_999_999);

        requests.destroy_empty();
        coin.destroy_for_testing();
    });

    dapp.end_with_adapters();
}

#[test]
fun test_withdraw_dust_shortfall_with_empty_protocols() {
    let mut dapp = deploy_with_adapters();

    dapp.tx_with_adapters!(|state, protocol_a_adapter, _protocol_b_adapter, scenario| {
        let sam_coin = state.deposit(
            coin::mint_for_testing(1_000_000_000, scenario.ctx()),
            scenario.ctx(),
        );

        // Deploy 50 units to A; they are reported unreclaimable below.
        let mut requests = state.rebalance(
            vector[option::none()],
            vector[option::some(type_name::with_defining_ids<ProtocolA>())],
            vector[50],
            scenario.ctx(),
        );
        let allocation_a = state.allocate_to_protocol(requests.pop_back(), ProtocolA {});
        protocol_a_adapter.balance.join(allocation_a);
        requests.destroy_empty();

        // Both protocols report ZERO withdrawable liquidity, so the 50-unit shortfall is rounding-dust
        // sized against an empty protocol set. The withdraw must settle with the idle part alone (no
        // requests, no reclaims) instead of dividing by the zero liquidity total.
        let mut protocol_request = ptr::request<BTC>();
        let registry = state.mut_registry();
        registry.approve_request(
            &mut protocol_request,
            ProtocolA {},
            fixed18::zero(),
            fixed18::u64_to_fixed18(1_000_000_000_000, 9),
            fixed18::zero(),
            balance::zero(),
        );
        registry.approve_request(
            &mut protocol_request,
            ProtocolB {},
            fixed18::zero(),
            fixed18::u64_to_fixed18(1_000_000_000_000, 9),
            fixed18::zero(),
            balance::zero(),
        );
        let liquidity = state.consume_protocol_earnings(protocol_request);

        let (coin, requests, reclaims) = state.withdraw(sam_coin, liquidity, scenario.ctx());
        requests.destroy_empty();
        reclaims.destroy_empty();

        // The full idle balance is served; the 50-unit drift stays in the vault.
        assert_eq!(coin.value(), 999_999_950);
        assert_eq!(state.total_coin_in(), 0);
        coin.destroy_for_testing();
    });

    dapp.end_with_adapters();
}

#[test]
fun test_withdraw_after_rebalance_with_earnings_and_apr() {
    let mut dapp = deploy_with_adapters();

    dapp.tx_with_adapters!(|state, protocol_a_adapter, protocol_b_adapter, scenario| {
        let sam_coin = state.deposit(
            coin::mint_for_testing(1_000_000_000, scenario.ctx()),
            scenario.ctx(),
        );

        let from_protocols = vector[option::none(), option::none()];
        let to_protocols = vector[
            option::some(type_name::with_defining_ids<ProtocolA>()),
            option::some(type_name::with_defining_ids<ProtocolB>()),
        ];
        let amounts = vector[500_000_000, 300_000_000];

        let mut requests = state.rebalance(from_protocols, to_protocols, amounts, scenario.ctx());

        let allocation_b = state.allocate_to_protocol(requests.pop_back(), ProtocolB {});
        let allocation_a = state.allocate_to_protocol(requests.pop_back(), ProtocolA {});

        assert_eq!(allocation_a.value(), 500_000_000);
        assert_eq!(allocation_b.value(), 300_000_000);

        protocol_a_adapter.balance.join(allocation_a);
        protocol_b_adapter.balance.join(allocation_b);

        protocol_a_adapter.available =
            protocol_a_adapter
                .available
                .add(
                    fixed18::u64_to_fixed18(500_000_000, 9),
                );

        protocol_b_adapter.available =
            protocol_b_adapter
                .available
                .add(
                    fixed18::u64_to_fixed18(300_000_000, 9),
                );

        let mut protocol_request = ptr::request<BTC>();
        let registry = state.mut_registry();

        requests.destroy_empty();

        registry.approve_request(
            &mut protocol_request,
            ProtocolA {},
            protocol_a_adapter.available,
            fixed18::u64_to_fixed18(1_000_000_000_000, 9),
            fixed18::u64_to_fixed18(100_000, 9),
            balance::create_for_testing(100_000),
        );

        registry.approve_request(
            &mut protocol_request,
            ProtocolB {},
            protocol_b_adapter.available,
            fixed18::u64_to_fixed18(1_000_000_000_000, 9),
            fixed18::u64_to_fixed18(500_000, 9),
            balance::create_for_testing(500_000),
        );

        let liquidity = state.consume_protocol_earnings(protocol_request);

        let (mut coin, mut requests, reclaims) = state.withdraw(sam_coin, liquidity, scenario.ctx());
        reclaims.destroy_empty();

        assert_eq!(coin.value(), 200_600_000);
        assert_eq!(requests.length(), 2);

        let mut request_b = requests.pop_back();
        // The virtual-offset rounding leaves 1 unit of the protocol-sourced amount unredeemed (kept by
        // the vault as the dead-share dust); here it lands on B, so B is asked for 1 less than 300M.
        assert_eq!(request_b.get_coin_amount(), 299_999_999);
        let coin_in_b = protocol_b_adapter.balance.split(request_b.get_coin_amount());
        request_b.fill(coin_in_b, ProtocolB {});
        let mut request_a = requests.pop_back();
        assert_eq!(request_a.get_coin_amount(), 500_000_000);
        let coin_in_a = protocol_a_adapter.balance.split(request_a.get_coin_amount());
        request_a.fill(coin_in_a, ProtocolA {});

        let coin_in_b = state.consume_withdraw(request_b, scenario.ctx());
        let coin_in_a = state.consume_withdraw(request_a, scenario.ctx());

        coin.join(coin_in_b);
        coin.join(coin_in_a);

        // Rounding leaves 1 unit unredeemed in protocol B, so the full exit returns 1 less. Burning the last
        // share clears the coin_in accounting to a clean zero (so the next deposit prices 1:1); the 1 stranded
        // unit stays physically deployed in B and surfaces as a negligible earning later.
        assert_eq!(coin.value(), 1_000_599_999);
        assert_eq!(state.total_coin_in(), 0);
        assert_eq!(state.available_liquidity().to_u64(9), 0);
        assert_eq!(state.deployed_liquidity().to_u64(9), 1);

        requests.destroy_empty();
        coin.destroy_for_testing();
    });

    dapp.end_with_adapters();
}

#[test]
fun test_protocol_withdraw_tolerates_redeem_shortfall() {
    let mut dapp = deploy_with_adapters();

    dapp.tx_with_adapters!(|state, protocol_a_adapter, protocol_b_adapter, scenario| {
        let sam_coin = state.deposit(
            coin::mint_for_testing(1_000_000_000, scenario.ctx()),
            scenario.ctx(),
        );

        // Deploy 800M into protocols, leaving 200M idle.
        let from_protocols = vector[option::none(), option::none()];
        let to_protocols = vector[
            option::some(type_name::with_defining_ids<ProtocolA>()),
            option::some(type_name::with_defining_ids<ProtocolB>()),
        ];
        let amounts = vector[500_000_000, 300_000_000];

        let mut requests = state.rebalance(from_protocols, to_protocols, amounts, scenario.ctx());

        let allocation_b = state.allocate_to_protocol(requests.pop_back(), ProtocolB {});
        let allocation_a = state.allocate_to_protocol(requests.pop_back(), ProtocolA {});

        protocol_a_adapter.balance.join(allocation_a);
        protocol_b_adapter.balance.join(allocation_b);

        protocol_a_adapter.available =
            protocol_a_adapter.available.add(fixed18::u64_to_fixed18(500_000_000, 9));
        protocol_b_adapter.available =
            protocol_b_adapter.available.add(fixed18::u64_to_fixed18(300_000_000, 9));

        requests.destroy_empty();

        let mut protocol_request = ptr::request<BTC>();
        let registry = state.mut_registry();

        registry.approve_request(
            &mut protocol_request,
            ProtocolA {},
            protocol_a_adapter.available,
            fixed18::u64_to_fixed18(1_000_000_000_000, 9),
            fixed18::zero(),
            balance::zero(),
        );

        registry.approve_request(
            &mut protocol_request,
            ProtocolB {},
            protocol_b_adapter.available,
            fixed18::u64_to_fixed18(1_000_000_000_000, 9),
            fixed18::zero(),
            balance::zero(),
        );

        let liquidity = state.consume_protocol_earnings(protocol_request);

        let (mut coin, mut requests, reclaims) = state.withdraw(sam_coin, liquidity, scenario.ctx());
        reclaims.destroy_empty();

        // 200M serviced directly from idle, 800M owed from protocols.
        assert_eq!(coin.value(), 200_000_000);
        assert_eq!(requests.length(), 2);

        // Each protocol redeems one unit less than requested (rounding shortfall).
        // The old exact-equality fill/consume would abort here.
        let mut request_b = requests.pop_back();
        let coin_in_b = protocol_b_adapter.balance.split(request_b.get_coin_amount() - 1);
        request_b.fill(coin_in_b, ProtocolB {});

        let mut request_a = requests.pop_back();
        let coin_in_a = protocol_a_adapter.balance.split(request_a.get_coin_amount() - 1);
        request_a.fill(coin_in_a, ProtocolA {});

        coin.join(state.consume_withdraw(request_b, scenario.ctx()));
        coin.join(state.consume_withdraw(request_a, scenario.ctx()));

        // User receives the full amount minus the 2-unit shortfall; tx does not revert.
        assert_eq!(coin.value(), 999_999_998);
        assert_eq!(state.total_coin_in(), 0);
        assert_eq!(protocol_a_adapter.balance.value(), 1);
        assert_eq!(protocol_b_adapter.balance.value(), 1);

        requests.destroy_empty();
        coin.destroy_for_testing();
    });

    dapp.end_with_adapters();
}

#[test]
// Regression: a low-APR protocol's withdraw share can exceed its available liquidity. The shortfall
// must be redistributed to a protocol with spare capacity rather than aborting the whole withdrawal.
fun test_withdraw_redistributes_shortfall_across_protocols() {
    let mut dapp = deploy_with_adapters();

    dapp.tx_with_adapters!(|state, protocol_a_adapter, protocol_b_adapter, scenario| {
        let sam_coin = state.deposit(
            coin::mint_for_testing(1_000_000_000, scenario.ctx()),
            scenario.ctx(),
        );

        // Deploy 800M (A=500M, B=300M), leaving 200M idle.
        let from_protocols = vector[option::none(), option::none()];
        let to_protocols = vector[
            option::some(type_name::with_defining_ids<ProtocolA>()),
            option::some(type_name::with_defining_ids<ProtocolB>()),
        ];
        let amounts = vector[500_000_000, 300_000_000];

        let mut requests = state.rebalance(from_protocols, to_protocols, amounts, scenario.ctx());

        let allocation_b = state.allocate_to_protocol(requests.pop_back(), ProtocolB {});
        let allocation_a = state.allocate_to_protocol(requests.pop_back(), ProtocolA {});

        protocol_a_adapter.balance.join(allocation_a);
        protocol_b_adapter.balance.join(allocation_b);

        protocol_a_adapter.available =
            protocol_a_adapter.available.add(fixed18::u64_to_fixed18(500_000_000, 9));
        protocol_b_adapter.available =
            protocol_b_adapter.available.add(fixed18::u64_to_fixed18(300_000_000, 9));

        requests.destroy_empty();

        let mut protocol_request = ptr::request<BTC>();
        let registry = state.mut_registry();

        // A has the higher APR (10%), B much lower (1%). The withdraw weighting (liquidity x 1/apr)
        // pushes the bulk of the withdrawal onto B, whose share (~686M) exceeds its 300M of liquidity.
        registry.approve_request(
            &mut protocol_request,
            ProtocolA {},
            protocol_a_adapter.available,
            fixed18::u64_to_fixed18(1_000_000_000_000, 9),
            fixed18::u64_to_fixed18(100_000_000, 9),
            balance::zero(),
        );
        registry.approve_request(
            &mut protocol_request,
            ProtocolB {},
            protocol_b_adapter.available,
            fixed18::u64_to_fixed18(1_000_000_000_000, 9),
            fixed18::u64_to_fixed18(10_000_000, 9),
            balance::zero(),
        );

        let liquidity = state.consume_protocol_earnings(protocol_request);

        let (mut coin, mut requests, reclaims) = state.withdraw(sam_coin, liquidity, scenario.ctx());
        reclaims.destroy_empty();

        // 200M from idle; the remaining 800M must be fully sourced from both protocols.
        assert_eq!(coin.value(), 200_000_000);
        assert_eq!(requests.length(), 2);

        let mut request_b = requests.pop_back();
        assert_eq!(request_b.get_coin_amount(), 300_000_000);
        let coin_in_b = protocol_b_adapter.balance.split(request_b.get_coin_amount());
        request_b.fill(coin_in_b, ProtocolB {});

        let mut request_a = requests.pop_back();
        // B capped at 300M, so A absorbs its full 500M via the greedy second pass.
        assert_eq!(request_a.get_coin_amount(), 500_000_000);
        let coin_in_a = protocol_a_adapter.balance.split(request_a.get_coin_amount());
        request_a.fill(coin_in_a, ProtocolA {});

        coin.join(state.consume_withdraw(request_b, scenario.ctx()));
        coin.join(state.consume_withdraw(request_a, scenario.ctx()));

        assert_eq!(coin.value(), 1_000_000_000);
        assert_eq!(state.total_coin_in(), 0);
        assert_eq!(state.deployed_liquidity().to_u64(9), 0);
        assert_eq!(protocol_a_adapter.balance.value(), 0);
        assert_eq!(protocol_b_adapter.balance.value(), 0);

        requests.destroy_empty();
        coin.destroy_for_testing();
    });

    dapp.end_with_adapters();
}

#[test]
// Regression: a partial withdrawal must give each protocol its weighted share of the FULL
// protocol-sourced amount. The old pass computed each share against the shrinking remainder, so with
// equal weights the first protocol was asked for 300M and the second only 100M instead of 200M each.
fun test_partial_withdraw_splits_by_weight() {
    let mut dapp = deploy_with_adapters();

    dapp.tx_with_adapters!(|state, protocol_a_adapter, protocol_b_adapter, scenario| {
        let mut sam_coin = state.deposit(
            coin::mint_for_testing(1_000_000_000, scenario.ctx()),
            scenario.ctx(),
        );

        // Deploy 400M into each protocol, leaving 200M idle.
        let from_protocols = vector[option::none(), option::none()];
        let to_protocols = vector[
            option::some(type_name::with_defining_ids<ProtocolA>()),
            option::some(type_name::with_defining_ids<ProtocolB>()),
        ];
        let mut requests = state.rebalance(
            from_protocols,
            to_protocols,
            vector[400_000_000, 400_000_000],
            scenario.ctx(),
        );
        let allocation_b = state.allocate_to_protocol(requests.pop_back(), ProtocolB {});
        let allocation_a = state.allocate_to_protocol(requests.pop_back(), ProtocolA {});
        protocol_a_adapter.balance.join(allocation_a);
        protocol_b_adapter.balance.join(allocation_b);
        protocol_a_adapter.available = fixed18::u64_to_fixed18(400_000_000, 9);
        protocol_b_adapter.available = fixed18::u64_to_fixed18(400_000_000, 9);
        requests.destroy_empty();

        // Equal liquidity and equal APR (10%) -> equal weights.
        let mut protocol_request = ptr::request<BTC>();
        let registry = state.mut_registry();
        registry.approve_request(
            &mut protocol_request,
            ProtocolA {},
            protocol_a_adapter.available,
            fixed18::u64_to_fixed18(1_000_000_000_000, 9),
            fixed18::u64_to_fixed18(100_000_000, 9),
            balance::zero(),
        );
        registry.approve_request(
            &mut protocol_request,
            ProtocolB {},
            protocol_b_adapter.available,
            fixed18::u64_to_fixed18(1_000_000_000_000, 9),
            fixed18::u64_to_fixed18(100_000_000, 9),
            balance::zero(),
        );
        let liquidity = state.consume_protocol_earnings(protocol_request);

        // Withdraw 600M: 200M from idle, 400M from the protocols, split 200M/200M by weight.
        let (mut coin, mut requests, mut reclaims) = state.withdraw(
            sam_coin.split(600_000_000, scenario.ctx()),
            liquidity,
            scenario.ctx(),
        );

        assert_eq!(coin.value(), 200_000_000);
        assert_eq!(requests.length(), 2);

        let mut request_b = requests.pop_back();
        assert_eq!(request_b.get_coin_amount(), 200_000_000);
        request_b.fill(protocol_b_adapter.balance.split(200_000_000), ProtocolB {});

        let mut request_a = requests.pop_back();
        assert_eq!(request_a.get_coin_amount(), 200_000_000);
        request_a.fill(protocol_a_adapter.balance.split(200_000_000), ProtocolA {});

        coin.join(state.consume_withdraw(request_b, scenario.ctx()));
        coin.join(state.consume_withdraw(request_a, scenario.ctx()));
        assert_eq!(coin.value(), 600_000_000);
        requests.destroy_empty();

        // Idle was drained, so a reclaim refills the 5% buffer (20M of the 400M post-withdraw total).
        assert_eq!(reclaims.length(), 1);
        let mut reclaim = reclaims.pop_back();
        assert_eq!(reclaim.amount(), 20_000_000);
        assert_eq!(*reclaim.from_witness().borrow(), type_name::with_defining_ids<ProtocolA>());
        reclaim.fill(protocol_a_adapter.balance.split(20_000_000), ProtocolA {});
        state.reclaim_from_protocol(reclaim);
        reclaims.destroy_empty();

        assert_eq!(state.balance(), 20_000_000);
        assert_eq!(state.total_coin_in(), 400_000_000);

        coin.destroy_for_testing();
        sam_coin.burn_for_testing();
    });

    dapp.end_with_adapters();
}

#[test]
fun test_rebalance_withdraw_rebalance() {
    let mut dapp = deploy_with_adapters();

    dapp.tx_with_adapters!(|state, protocol_a_adapter, protocol_b_adapter, scenario| {
        let mut sam_coin = state.deposit(
            coin::mint_for_testing(1_000_000_000, scenario.ctx()),
            scenario.ctx(),
        );

        let from_protocols = vector[option::none(), option::none()];
        let to_protocols = vector[
            option::some(type_name::with_defining_ids<ProtocolA>()),
            option::some(type_name::with_defining_ids<ProtocolB>()),
        ];
        let amounts = vector[500_000_000, 300_000_000];

        let mut requests = state.rebalance(from_protocols, to_protocols, amounts, scenario.ctx());

        let allocation_b = state.allocate_to_protocol(requests.pop_back(), ProtocolB {});
        let allocation_a = state.allocate_to_protocol(requests.pop_back(), ProtocolA {});

        assert_eq!(allocation_a.value(), 500_000_000);
        assert_eq!(allocation_b.value(), 300_000_000);

        protocol_a_adapter.balance.join(allocation_a);
        protocol_b_adapter.balance.join(allocation_b);

        protocol_a_adapter.available =
            protocol_a_adapter.available.add(fixed18::u64_to_fixed18(500_000_000, 9));

        protocol_b_adapter.available =
            protocol_b_adapter.available.add(fixed18::u64_to_fixed18(300_000_000, 9));

        let mut protocol_request = ptr::request<BTC>();
        let registry = state.mut_registry();

        requests.destroy_empty();

        registry.approve_request(
            &mut protocol_request,
            ProtocolA {},
            protocol_a_adapter.available,
            fixed18::u64_to_fixed18(1_000_000_000_000, 9),
            fixed18::zero(),
            balance::create_for_testing(100_000_000),
        );

        registry.approve_request(
            &mut protocol_request,
            ProtocolB {},
            protocol_b_adapter.available,
            fixed18::u64_to_fixed18(1_000_000_000_000, 9),
            fixed18::zero(),
            balance::create_for_testing(500_000),
        );

        let liquidity = state.consume_protocol_earnings(protocol_request);

        let (coin, requests, reclaims) = state.withdraw(
            sam_coin.split(100_000_000, scenario.ctx()),
            liquidity,
            scenario.ctx(),
        );
        reclaims.destroy_empty();

        assert_eq!(requests.length(), 0);
        // Virtual-offset rounding redeems 1 unit less, leaving it idle in the vault.
        assert_eq!(coin.value(), 110_049_999);

        requests.destroy_empty();

        let from_protocols = vector[
            option::some(type_name::with_defining_ids<ProtocolA>()),
            option::some(type_name::with_defining_ids<ProtocolB>()),
        ];
        let to_protocols = vector[option::none(), option::none()];
        let amounts = vector[131_500_000, 131_500_000];

        let mut requests = state.rebalance(from_protocols, to_protocols, amounts, scenario.ctx());

        let mut request_b = requests.pop_back();
        let mut request_a = requests.pop_back();

        let amount_b = request_b.amount();
        let amount_a = request_a.amount();

        request_b.fill(
            protocol_b_adapter.balance.split(amount_b),
            ProtocolB {},
        );
        request_a.fill(
            protocol_a_adapter.balance.split(amount_a),
            ProtocolA {},
        );

        state.reclaim_from_protocol(request_b);
        state.reclaim_from_protocol(request_a);

        // The 1 unit not redeemed above stays idle, so balance/available/total are each 1 higher.
        assert_eq!(state.balance(), 453_450_001);
        assert_eq!(state.deployed_liquidity().to_u64(9), 537_000_000);
        assert_eq!(state.available_liquidity().to_u64(9), 453_450_001);
        assert_eq!(state.total_coin_in(), 537_000_000 + 453_450_001);

        requests.destroy_empty();
        sam_coin.burn_for_testing();
        coin.destroy_for_testing();
    });

    dapp.end_with_adapters();
}

#[test, expected_failure(abort_code = errors::EProtocolPaused, location = sam::state_inner)]
fun test_protocol_paused() {
    let mut dapp = deploy_with_adapters();

    dapp.tx_with_adapters!(|state, _, _, scenario| {
        state.set_paused(true);

        let coin = state.deposit(
            coin::mint_for_testing(1_000_000_000, scenario.ctx()),
            scenario.ctx(),
        );

        destroy(coin);
    });

    dapp.end_with_adapters();
}

#[test, expected_failure(abort_code = errors::EZeroCoinValue, location = sam::state_inner)]
fun test_withdraw_zero_value() {
    let mut dapp = deploy_with_adapters();

    dapp.tx_with_adapters!(|state, _, _, scenario| {
        let mut protocol_request = ptr::request<BTC>();
        let registry = state.mut_registry();

        registry.approve_request(
            &mut protocol_request,
            ProtocolA {},
            fixed18::zero(),
            fixed18::u64_to_fixed18(1_000_000_000_000, 9),
            fixed18::zero(),
            balance::zero(),
        );

        registry.approve_request(
            &mut protocol_request,
            ProtocolB {},
            fixed18::zero(),
            fixed18::u64_to_fixed18(1_000_000_000_000, 9),
            fixed18::zero(),
            balance::zero(),
        );

        let liquidity = state.consume_protocol_earnings(protocol_request);

        let (coin, requests, reclaims) = state.withdraw(
            coin::mint_for_testing(0, scenario.ctx()),
            liquidity,
            scenario.ctx(),
        );
        reclaims.destroy_empty();

        requests.destroy_empty();
        coin.destroy_for_testing();
    });

    dapp.end_with_adapters();
}

#[test]
fun test_deposit_maximum_value() {
    let mut dapp = deploy_with_adapters();

    dapp.tx_with_adapters!(|state, _, _, scenario| {
        let coin = state.deposit(
            coin::mint_for_testing(18446744073709551614u64, scenario.ctx()),
            scenario.ctx(),
        );

        assert_eq!(coin.value(), 18446744073709551614u64);
        assert_eq!(state.balance(), 18446744073709551614u64);
        assert_eq!(state.available_liquidity().to_u64(9), 18446744073709551614u64);
        assert_eq!(state.deployed_liquidity(), fixed18::zero());
        assert_eq!(state.total_coin_in(), 18446744073709551614u64);

        coin.burn_for_testing();
    });

    dapp.end_with_adapters();
}

#[test]
fun test_multiple_consecutive_deposits() {
    let mut dapp = deploy_with_adapters();

    dapp.tx_with_adapters!(|state, _, _, scenario| {
        // First deposit
        let coin1 = state.deposit(
            coin::mint_for_testing(500_000_000, scenario.ctx()),
            scenario.ctx(),
        );

        assert_eq!(coin1.value(), 500_000_000);
        assert_eq!(state.balance(), 500_000_000);
        assert_eq!(state.available_liquidity().to_u64(9), 500_000_000);
        assert_eq!(state.deployed_liquidity(), fixed18::zero());
        assert_eq!(state.total_coin_in(), 500_000_000);

        // Second deposit
        let coin2 = state.deposit(
            coin::mint_for_testing(300_000_000, scenario.ctx()),
            scenario.ctx(),
        );

        assert_eq!(coin2.value(), 300_000_000);
        assert_eq!(state.balance(), 800_000_000);
        assert_eq!(state.available_liquidity().to_u64(9), 800_000_000);
        assert_eq!(state.deployed_liquidity(), fixed18::zero());
        assert_eq!(state.total_coin_in(), 800_000_000);

        // Third deposit
        let coin3 = state.deposit(
            coin::mint_for_testing(200_000_000, scenario.ctx()),
            scenario.ctx(),
        );

        assert_eq!(coin3.value(), 200_000_000);
        assert_eq!(state.balance(), 1_000_000_000);
        assert_eq!(state.available_liquidity().to_u64(9), 1_000_000_000);
        assert_eq!(state.deployed_liquidity(), fixed18::zero());
        assert_eq!(state.total_coin_in(), 1_000_000_000);

        coin1.burn_for_testing();
        coin2.burn_for_testing();
        coin3.burn_for_testing();
    });

    dapp.end_with_adapters();
}

#[test, expected_failure(abort_code = errors::EProtocolPaused, location = sam::state_inner)]
fun test_withdraw_when_paused() {
    let mut dapp = deploy_with_adapters();

    dapp.tx_with_adapters!(|state, _, _, scenario| {
        let mut sam_coin = state.deposit(
            coin::mint_for_testing(1_000_000_000, scenario.ctx()),
            scenario.ctx(),
        );

        state.set_paused(true);

        let mut protocol_request = ptr::request<BTC>();
        let registry = state.mut_registry();

        registry.approve_request(
            &mut protocol_request,
            ProtocolA {},
            fixed18::zero(),
            fixed18::u64_to_fixed18(1_000_000_000_000, 9),
            fixed18::zero(),
            balance::zero(),
        );

        registry.approve_request(
            &mut protocol_request,
            ProtocolB {},
            fixed18::zero(),
            fixed18::u64_to_fixed18(1_000_000_000_000, 9),
            fixed18::zero(),
            balance::zero(),
        );

        let liquidity = state.consume_protocol_earnings(protocol_request);
        let (coin, requests, reclaims) = state.withdraw(
            sam_coin.split(500_000_000, scenario.ctx()),
            liquidity,
            scenario.ctx(),
        );
        reclaims.destroy_empty();

        requests.destroy_empty();
        coin.destroy_for_testing();
        sam_coin.burn_for_testing();
    });

    dapp.end_with_adapters();
}

#[test, expected_failure(abort_code = errors::EInsufficientLiquidity, location = sam::state_inner)]
fun test_withdraw_insufficient_liquidity() {
    let mut dapp = deploy_with_adapters();

    dapp.tx_with_adapters!(|state, _, _, scenario| {
        let mut sam_coin = state.deposit(
            coin::mint_for_testing(1_000_000_000, scenario.ctx()),
            scenario.ctx(),
        );

        let from_protocols = vector[option::none(), option::none()];
        let to_protocols = vector[
            option::some(type_name::with_defining_ids<ProtocolA>()),
            option::some(type_name::with_defining_ids<ProtocolB>()),
        ];
        let amounts = vector[500_000_000, 500_000_000];

        let requests = state.rebalance(from_protocols, to_protocols, amounts, scenario.ctx());
        destroy(requests);

        let mut protocol_request = ptr::request<BTC>();
        let registry = state.mut_registry();

        registry.approve_request(
            &mut protocol_request,
            ProtocolA {},
            fixed18::zero(),
            fixed18::u64_to_fixed18(1_000_000_000_000, 9),
            fixed18::zero(),
            balance::zero(),
        );

        registry.approve_request(
            &mut protocol_request,
            ProtocolB {},
            fixed18::zero(),
            fixed18::u64_to_fixed18(1_000_000_000_000, 9),
            fixed18::zero(),
            balance::zero(),
        );

        let liquidity = state.consume_protocol_earnings(protocol_request);
        let (coin, requests, reclaims) = state.withdraw(
            sam_coin.split(1_000_000_000, scenario.ctx()),
            liquidity,
            scenario.ctx(),
        );
        reclaims.destroy_empty();

        destroy(requests);
        coin.destroy_for_testing();
        sam_coin.burn_for_testing();
    });

    dapp.end_with_adapters();
}

#[test]
fun test_partial_withdrawal() {
    let mut dapp = deploy_with_adapters();

    dapp.tx_with_adapters!(|state, _, _, scenario| {
        let mut sam_coin = state.deposit(
            coin::mint_for_testing(1_000_000_000, scenario.ctx()),
            scenario.ctx(),
        );

        let mut protocol_request = ptr::request<BTC>();
        let registry = state.mut_registry();

        registry.approve_request(
            &mut protocol_request,
            ProtocolA {},
            fixed18::zero(),
            fixed18::u64_to_fixed18(1_000_000_000_000, 9),
            fixed18::zero(),
            balance::zero(),
        );

        registry.approve_request(
            &mut protocol_request,
            ProtocolB {},
            fixed18::zero(),
            fixed18::u64_to_fixed18(1_000_000_000_000, 9),
            fixed18::zero(),
            balance::zero(),
        );

        let liquidity = state.consume_protocol_earnings(protocol_request);
        let (coin, requests, reclaims) = state.withdraw(
            sam_coin.split(300_000_000, scenario.ctx()),
            liquidity,
            scenario.ctx(),
        );
        reclaims.destroy_empty();

        assert_eq!(coin.value(), 300_000_000);
        assert_eq!(state.balance(), 700_000_000);
        assert_eq!(state.available_liquidity().to_u64(9), 700_000_000);
        assert_eq!(state.total_coin_in(), 700_000_000);

        requests.destroy_empty();
        coin.destroy_for_testing();
        sam_coin.burn_for_testing();
    });

    dapp.end_with_adapters();
}

#[test]
fun test_full_withdrawal() {
    let mut dapp = deploy_with_adapters();

    dapp.tx_with_adapters!(|state, _, _, scenario| {
        let sam_coin = state.deposit(
            coin::mint_for_testing(1_000_000_000, scenario.ctx()),
            scenario.ctx(),
        );

        let mut protocol_request = ptr::request<BTC>();
        let registry = state.mut_registry();

        registry.approve_request(
            &mut protocol_request,
            ProtocolA {},
            fixed18::zero(),
            fixed18::u64_to_fixed18(1_000_000_000_000, 9),
            fixed18::zero(),
            balance::zero(),
        );

        registry.approve_request(
            &mut protocol_request,
            ProtocolB {},
            fixed18::zero(),
            fixed18::u64_to_fixed18(1_000_000_000_000, 9),
            fixed18::zero(),
            balance::zero(),
        );

        let liquidity = state.consume_protocol_earnings(protocol_request);
        let (coin, requests, reclaims) = state.withdraw(sam_coin, liquidity, scenario.ctx());
        reclaims.destroy_empty();

        assert_eq!(coin.value(), 1_000_000_000);
        assert_eq!(state.balance(), 0);
        assert_eq!(state.available_liquidity().to_u64(9), 0);
        assert_eq!(state.total_coin_in(), 0);

        requests.destroy_empty();
        coin.destroy_for_testing();
    });

    dapp.end_with_adapters();
}

#[
    test,
    expected_failure(
        abort_code = errors::ERebalanceWitnessMismatch,
        location = sam::state_inner,
    ),
]
fun test_rebalance_invalid_protocol() {
    let mut dapp = deploy_with_adapters();

    dapp.tx_with_adapters!(|state, _, _, scenario| {
        let from_protocols = vector[option::none(), option::none()];
        let to_protocols = vector[
            option::some(type_name::with_defining_ids<ProtocolC>()),
            option::some(type_name::with_defining_ids<ProtocolA>()),
        ];
        let amounts = vector[500_000_000, 300_000_000];

        let requests = state.rebalance(from_protocols, to_protocols, amounts, scenario.ctx());
        destroy(requests);
    });

    dapp.end_with_adapters();
}

#[test, expected_failure(abort_code = errors::EWithdrawAmountMismatch, location = sam::wdr)]
// A withdrawer cannot settle a protocol-sourced withdrawal without running the adapter fills: consuming
// an unfilled request aborts instead of silently forfeiting the amount as unreachable principal.
fun test_consume_unfilled_withdraw_request_aborts() {
    let mut dapp = deploy_with_adapters();

    dapp.tx_with_adapters!(|state, protocol_a_adapter, protocol_b_adapter, scenario| {
        let sam_coin = state.deposit(
            coin::mint_for_testing(1_000_000_000, scenario.ctx()),
            scenario.ctx(),
        );

        let from_protocols = vector[option::none(), option::none()];
        let to_protocols = vector[
            option::some(type_name::with_defining_ids<ProtocolA>()),
            option::some(type_name::with_defining_ids<ProtocolB>()),
        ];
        let amounts = vector[500_000_000, 300_000_000];

        let mut requests = state.rebalance(from_protocols, to_protocols, amounts, scenario.ctx());
        let allocation_b = state.allocate_to_protocol(requests.pop_back(), ProtocolB {});
        let allocation_a = state.allocate_to_protocol(requests.pop_back(), ProtocolA {});
        protocol_a_adapter.balance.join(allocation_a);
        protocol_b_adapter.balance.join(allocation_b);
        protocol_a_adapter.available = fixed18::u64_to_fixed18(500_000_000, 9);
        protocol_b_adapter.available = fixed18::u64_to_fixed18(300_000_000, 9);
        requests.destroy_empty();

        let mut protocol_request = ptr::request<BTC>();
        let registry = state.mut_registry();
        registry.approve_request(
            &mut protocol_request,
            ProtocolA {},
            protocol_a_adapter.available,
            fixed18::u64_to_fixed18(1_000_000_000_000, 9),
            fixed18::zero(),
            balance::zero(),
        );
        registry.approve_request(
            &mut protocol_request,
            ProtocolB {},
            protocol_b_adapter.available,
            fixed18::u64_to_fixed18(1_000_000_000_000, 9),
            fixed18::zero(),
            balance::zero(),
        );
        let liquidity = state.consume_protocol_earnings(protocol_request);

        let (coin, mut requests, reclaims) = state.withdraw(sam_coin, liquidity, scenario.ctx());

        // Skip the adapter fill and consume directly: must abort in wdr::consume.
        let settled = state.consume_withdraw(requests.pop_back(), scenario.ctx());

        destroy(settled);
        destroy(requests);
        destroy(reclaims);
        destroy(coin);
    });

    dapp.end_with_adapters();
}

#[test, expected_failure(abort_code = errors::EProtocolPaused, location = sam::state_inner)]
fun test_rebalance_when_paused() {
    let mut dapp = deploy_with_adapters();

    dapp.tx_with_adapters!(|state, _, _, scenario| {
        state.set_paused(true);

        let from_protocols = vector[option::none(), option::none()];
        let to_protocols = vector[
            option::some(type_name::with_defining_ids<ProtocolA>()),
            option::some(type_name::with_defining_ids<ProtocolB>()),
        ];
        let amounts = vector[500_000_000, 300_000_000];

        let requests = state.rebalance(from_protocols, to_protocols, amounts, scenario.ctx());
        destroy(requests);
    });

    dapp.end_with_adapters();
}

#[test, expected_failure(abort_code = errors::EZeroCoinValue, location = sam::state_inner)]
fun test_rebalance_zero_amounts() {
    let mut dapp = deploy_with_adapters();

    dapp.tx_with_adapters!(|state, _, _, scenario| {
        let from_protocols = vector[option::none(), option::none()];
        let to_protocols = vector[
            option::some(type_name::with_defining_ids<ProtocolA>()),
            option::some(type_name::with_defining_ids<ProtocolB>()),
        ];
        let amounts = vector[0, 0];

        let requests = state.rebalance(from_protocols, to_protocols, amounts, scenario.ctx());
        destroy(requests);
    });

    dapp.end_with_adapters();
}

#[test]
fun test_rebalance_maximum_amounts() {
    let mut dapp = deploy_with_adapters();

    dapp.tx_with_adapters!(|state, protocol_a_adapter, protocol_b_adapter, scenario| {
        let sam_coin = state.deposit(
            coin::mint_for_testing(18446744073709551614u64, scenario.ctx()),
            scenario.ctx(),
        );

        let from_protocols = vector[option::none(), option::none()];
        let to_protocols = vector[
            option::some(type_name::with_defining_ids<ProtocolA>()),
            option::some(type_name::with_defining_ids<ProtocolB>()),
        ];
        let amounts = vector[9223372036854775807u64, 9223372036854775807u64];

        let mut requests = state.rebalance(from_protocols, to_protocols, amounts, scenario.ctx());

        let allocation_b = state.allocate_to_protocol(requests.pop_back(), ProtocolB {});
        let allocation_a = state.allocate_to_protocol(requests.pop_back(), ProtocolA {});

        assert_eq!(allocation_a.value(), 9223372036854775807u64);
        assert_eq!(allocation_b.value(), 9223372036854775807u64);

        protocol_a_adapter.balance.join(allocation_a);
        protocol_b_adapter.balance.join(allocation_b);

        protocol_a_adapter.available =
            protocol_a_adapter.available.add(fixed18::u64_to_fixed18(9223372036854775807u64, 9));

        protocol_b_adapter.available =
            protocol_b_adapter.available.add(fixed18::u64_to_fixed18(9223372036854775807u64, 9));

        requests.destroy_empty();
        sam_coin.burn_for_testing();
    });

    dapp.end_with_adapters();
}

#[test]
fun test_fee_collection_during_operations() {
    let mut dapp = deploy_with_adapters();

    dapp.tx_with_adapters!(|state, _, _, scenario| {
        // Set up fees
        state.update_deposit_fee(100); // 1% deposit fee
        state.update_withdraw_fee(200); // 2% withdraw fee
        state.update_protocol_fee(50); // 0.5% protocol fee

        // Test deposit fee collection
        let deposit_amount = 1_000_000_000;
        let sam_coin = state.deposit(
            coin::mint_for_testing(deposit_amount, scenario.ctx()),
            scenario.ctx(),
        );

        // Expected deposit fee: 1_000_000_000 * 1% = 10_000_000
        assert_eq!(state.fees().deposit(), 10_000_000);

        // Test rebalance fee collection
        let from_protocols = vector[option::none(), option::none()];
        let to_protocols = vector[
            option::some(type_name::with_defining_ids<ProtocolA>()),
            option::some(type_name::with_defining_ids<ProtocolB>()),
        ];
        let amounts = vector[500_000_000, 300_000_000];

        let requests = state.rebalance(from_protocols, to_protocols, amounts, scenario.ctx());
        destroy(requests);

        // Test protocol fee collection
        let mut protocol_request = ptr::request<BTC>();
        let registry = state.mut_registry();

        registry.approve_request(
            &mut protocol_request,
            ProtocolA {},
            fixed18::u64_to_fixed18(500_000_000, 9),
            fixed18::u64_to_fixed18(1_000_000_000_000, 9),
            fixed18::zero(),
            balance::create_for_testing(0),
        );

        registry.approve_request(
            &mut protocol_request,
            ProtocolB {},
            fixed18::u64_to_fixed18(300_000_000, 9),
            fixed18::u64_to_fixed18(1_000_000_000_000, 9),
            fixed18::zero(),
            balance::create_for_testing(0),
        );

        let liquidity = state.consume_protocol_earnings(protocol_request);

        assert_eq!(state.fees().protocol(), 0);

        // Test withdraw fee collection
        let (coin, mut requests, reclaims) = state.withdraw(sam_coin, liquidity, scenario.ctx());
        reclaims.destroy_empty();

        let mut request_b = requests.pop_back();
        let mut request_a = requests.pop_back();

        request_a.fill(balance::create_for_testing(500_000_000), ProtocolA {});
        request_b.fill(balance::create_for_testing(300_000_000), ProtocolB {});

        let coin_in_a = state.consume_withdraw(request_a, scenario.ctx());
        let coin_in_b = state.consume_withdraw(request_b, scenario.ctx());

        coin_in_a.destroy_for_testing();
        coin_in_b.destroy_for_testing();

        // Expected withdraw fee: 2% of 990_000_000 = 19_800_000
        assert_eq!(state.fees().withdraw(), 19_800_000);

        requests.destroy_empty();
        coin.destroy_for_testing();
    });

    dapp.end_with_adapters();
}

#[test]
fun test_fee_withdrawal() {
    let mut dapp = deploy_with_adapters();

    dapp.tx_with_adapters!(|state, _, _, scenario| {
        // Set up fees
        state.update_deposit_fee(100); // 1% deposit fee
        state.update_withdraw_fee(200); // 2% withdraw fee
        state.update_protocol_fee(50); // 0.5% protocol fee

        // Collect some fees
        let sam_coin = state.deposit(
            coin::mint_for_testing(1_000_000_000, scenario.ctx()),
            scenario.ctx(),
        );

        // Expected deposit fee: 1_000_000_000 * 1% = 10_000_000
        assert_eq!(state.fees().deposit(), 10_000_000);

        // Withdraw deposit fees
        let deposit_fees = state.mut_fees().withdraw_deposit();
        assert_eq!(deposit_fees.value(), 10_000_000);
        assert_eq!(state.fees().deposit(), 0);

        // Test protocol fee withdrawal
        let mut protocol_request = ptr::request<BTC>();
        let registry = state.mut_registry();

        registry.approve_request(
            &mut protocol_request,
            ProtocolA {},
            fixed18::u64_to_fixed18(500_000_000, 9),
            fixed18::u64_to_fixed18(1_000_000_000_000, 9),
            fixed18::zero(),
            balance::create_for_testing(100_000),
        );

        registry.approve_request(
            &mut protocol_request,
            ProtocolB {},
            fixed18::u64_to_fixed18(300_000_000, 9),
            fixed18::u64_to_fixed18(1_000_000_000_000, 9),
            fixed18::zero(),
            balance::create_for_testing(50_000),
        );
        let liquidity = state.consume_protocol_earnings(protocol_request);

        // Expected protocol fee: 150_000 * 0.5% = 750
        assert_eq!(state.fees().protocol(), 750);

        // Withdraw protocol fees
        let protocol_fees = state.mut_fees().withdraw_protocol();
        assert_eq!(protocol_fees.value(), 750);
        assert_eq!(state.fees().protocol(), 0);

        // Test withdraw fee withdrawal
        let (coin, requests, reclaims) = state.withdraw(sam_coin, liquidity, scenario.ctx());
        reclaims.destroy_empty();

        // Expected withdraw fee
        assert_eq!(state.fees().withdraw(), 19_802_985);

        // Withdraw withdraw fees
        let withdraw_fees = state.mut_fees().withdraw_withdraw();
        assert_eq!(withdraw_fees.value(), 19_802_985);
        assert_eq!(state.fees().withdraw(), 0);

        // Test withdrawing all fees at once
        let sam_coin2 = state.deposit(
            coin::mint_for_testing(1_000_000_000, scenario.ctx()),
            scenario.ctx(),
        );

        // Expected deposit fee: 1_000_000_000 * 1% = 10_000_000
        assert_eq!(state.fees().deposit(), 10_000_000);

        let all_fees = state.mut_fees().withdraw_all();
        assert_eq!(all_fees.value(), 10_000_000);
        assert_eq!(state.fees().deposit(), 0);
        assert_eq!(state.fees().withdraw(), 0);
        assert_eq!(state.fees().protocol(), 0);

        requests.destroy_empty();
        coin.destroy_for_testing();
        sam_coin2.burn_for_testing();
        deposit_fees.destroy_for_testing();
        protocol_fees.destroy_for_testing();
        withdraw_fees.destroy_for_testing();
        all_fees.destroy_for_testing();
    });

    dapp.end_with_adapters();
}

#[
    test,
    expected_failure(
        abort_code = errors::ERebalanceWitnessMismatch,
        location = sam::state_inner,
    ),
]
fun test_operations_with_unregistered_protocol() {
    let mut dapp = deploy_with_adapters();

    dapp.tx_with_adapters!(|state, _, _, scenario| {
        // Try to perform operations with ProtocolC which is not registered
        let from_protocols = vector[option::none()];
        let to_protocols = vector[option::some(type_name::with_defining_ids<ProtocolC>())];
        let amounts = vector[500_000_000];

        let requests = state.rebalance(from_protocols, to_protocols, amounts, scenario.ctx());
        destroy(requests);
    });

    dapp.end_with_adapters();
}

#[test]
fun test_state_updates_after_multiple_operations() {
    let mut dapp = deploy_with_adapters();

    dapp.tx_with_adapters!(|state, protocol_a_adapter, protocol_b_adapter, scenario| {
        // Initial deposit
        let mut sam_coin = state.deposit(
            coin::mint_for_testing(1_000_000_000, scenario.ctx()),
            scenario.ctx(),
        );

        assert_eq!(state.balance(), 1_000_000_000);
        assert_eq!(state.available_liquidity().to_u64(9), 1_000_000_000);
        assert_eq!(state.deployed_liquidity(), fixed18::zero());
        assert_eq!(state.total_coin_in(), 1_000_000_000);

        // First rebalance
        let from_protocols = vector[option::none(), option::none()];
        let to_protocols = vector[
            option::some(type_name::with_defining_ids<ProtocolA>()),
            option::some(type_name::with_defining_ids<ProtocolB>()),
        ];
        let amounts = vector[500_000_000, 300_000_000];

        let mut requests = state.rebalance(from_protocols, to_protocols, amounts, scenario.ctx());

        let allocation_b = state.allocate_to_protocol(requests.pop_back(), ProtocolB {});
        let allocation_a = state.allocate_to_protocol(requests.pop_back(), ProtocolA {});

        requests.destroy_empty();

        protocol_a_adapter.balance.join(allocation_a);
        protocol_b_adapter.balance.join(allocation_b);

        assert_eq!(state.balance(), 200_000_000);
        assert_eq!(state.available_liquidity().to_u64(9), 200_000_000);
        assert_eq!(state.deployed_liquidity().to_u64(9), 800_000_000);
        assert_eq!(state.total_coin_in(), 1_000_000_000);

        // Second deposit
        let sam_coin2 = state.deposit(
            coin::mint_for_testing(500_000_000, scenario.ctx()),
            scenario.ctx(),
        );

        assert_eq!(state.balance(), 700_000_000);
        assert_eq!(state.available_liquidity().to_u64(9), 700_000_000);
        assert_eq!(state.deployed_liquidity().to_u64(9), 800_000_000);
        assert_eq!(state.total_coin_in(), 1_500_000_000);

        // Second rebalance
        let from_protocols = vector[option::none(), option::none()];
        let to_protocols = vector[
            option::some(type_name::with_defining_ids<ProtocolA>()),
            option::some(type_name::with_defining_ids<ProtocolB>()),
        ];
        let amounts = vector[300_000_000, 200_000_000];

        let mut requests = state.rebalance(from_protocols, to_protocols, amounts, scenario.ctx());

        let allocation_b = state.allocate_to_protocol(requests.pop_back(), ProtocolB {});
        let allocation_a = state.allocate_to_protocol(requests.pop_back(), ProtocolA {});

        protocol_a_adapter.balance.join(allocation_a);
        protocol_b_adapter.balance.join(allocation_b);

        requests.destroy_empty();

        assert_eq!(state.balance(), 200_000_000);
        assert_eq!(state.available_liquidity().to_u64(9), 200_000_000);
        assert_eq!(state.deployed_liquidity().to_u64(9), 1_300_000_000);
        assert_eq!(state.total_coin_in(), 1_500_000_000);

        // Partial withdrawal
        let mut protocol_request = ptr::request<BTC>();
        let registry = state.mut_registry();

        registry.approve_request(
            &mut protocol_request,
            ProtocolA {},
            fixed18::u64_to_fixed18(800_000_000, 9),
            fixed18::u64_to_fixed18(1_000_000_000_000, 9),
            fixed18::zero(),
            balance::zero(),
        );

        registry.approve_request(
            &mut protocol_request,
            ProtocolB {},
            fixed18::u64_to_fixed18(500_000_000, 9),
            fixed18::u64_to_fixed18(1_000_000_000_000, 9),
            fixed18::zero(),
            balance::zero(),
        );

        let liquidity = state.consume_protocol_earnings(protocol_request);
        let (mut coin, mut requests, mut reclaims) = state.withdraw(
            sam_coin.split(500_000_000, scenario.ctx()),
            liquidity,
            scenario.ctx(),
        );
        // The withdraw drains idle (200M), pulls 300M from protocols, and plans a 50M reclaim (5% buffer
        // of the 1B post-withdraw total). Counters settle as each request is consumed, so settle them
        // all before asserting.
        assert_eq!(reclaims.length(), 1);

        while (!requests.is_empty()) {
            let mut req = requests.pop_back();
            let amt = req.get_coin_amount();
            if (req.get_witness() == type_name::with_defining_ids<ProtocolA>()) {
                req.fill(protocol_a_adapter.balance.split(amt), ProtocolA {});
            } else {
                req.fill(protocol_b_adapter.balance.split(amt), ProtocolB {});
            };
            coin.join(state.consume_withdraw(req, scenario.ctx()));
        };
        requests.destroy_empty();

        let mut reclaim = reclaims.pop_back();
        let amt = reclaim.amount();
        if (*reclaim.from_witness().borrow() == type_name::with_defining_ids<ProtocolA>()) {
            reclaim.fill(protocol_a_adapter.balance.split(amt), ProtocolA {});
        } else {
            reclaim.fill(protocol_b_adapter.balance.split(amt), ProtocolB {});
        };
        state.reclaim_from_protocol(reclaim);
        reclaims.destroy_empty();

        // After settling: idle refilled to the 50M buffer, deployed down by the 300M withdrawn plus the
        // 50M reclaimed, balances and counters all consistent.
        assert_eq!(state.balance(), 50_000_000);
        assert_eq!(state.available_liquidity().to_u64(9), 50_000_000);
        assert_eq!(state.deployed_liquidity().to_u64(9), 950_000_000);
        assert_eq!(state.total_coin_in(), 1_000_000_000);

        coin.destroy_for_testing();
        sam_coin.burn_for_testing();
        sam_coin2.burn_for_testing();
    });

    dapp.end_with_adapters();
}

#[test]
fun test_incentive_vests_linearly() {
    let mut dapp = deploy_with_adapters();

    dapp.tx_with_adapters!(|state, _, _, scenario| {
        // One depositor holds all shares.
        let sam = state.deposit(coin::mint_for_testing<BTC>(1_000_000, scenario.ctx()), scenario.ctx());
        assert_eq!(state.exchange_rate().coin_in(), 1_000_000);
        assert_eq!(state.exchange_rate().sam(), 1_000_000);

        let mut clock = sui::clock::create_for_testing(scenario.ctx());
        // Fund 1_000_000 vesting over 1000ms. Nothing has vested at start.
        state.add_incentive(balance::create_for_testing<BTC>(1_000_000), 1000, &clock);
        state.accrue_incentive(&clock);
        assert_eq!(state.exchange_rate().coin_in(), 1_000_000);

        // Halfway: half vests into the rate, no new shares minted.
        clock.set_for_testing(500);
        state.accrue_incentive(&clock);
        assert_eq!(state.exchange_rate().coin_in(), 1_500_000);
        assert_eq!(state.exchange_rate().sam(), 1_000_000);

        // Past the end: the remainder vests.
        clock.set_for_testing(2000);
        state.accrue_incentive(&clock);
        assert_eq!(state.exchange_rate().coin_in(), 2_000_000);
        assert_eq!(state.exchange_rate().sam(), 1_000_000);

        sam.burn_for_testing();
        clock.destroy_for_testing();
    });

    dapp.end_with_adapters();
}

#[test]
fun test_incentive_on_empty_vault_routes_to_fees() {
    let mut dapp = deploy_with_adapters();

    dapp.tx_with_adapters!(|state, _, _, scenario| {
        // No shares outstanding. A vesting incentive must not inflate the rate (which the next depositor
        // would capture 1:1); it is routed to the protocol fee balance instead.
        let mut clock = sui::clock::create_for_testing(scenario.ctx());
        state.add_incentive(balance::create_for_testing<BTC>(1_000_000), 1000, &clock);

        clock.set_for_testing(2000);
        state.accrue_incentive(&clock);

        assert_eq!(state.exchange_rate().coin_in(), 0);
        assert_eq!(state.exchange_rate().sam(), 0);

        let fees = state.withdraw_all_fees();
        assert_eq!(fees.value(), 1_000_000);

        destroy(fees);
        clock.destroy_for_testing();
    });

    dapp.end_with_adapters();
}

#[test]
// Regression: reclaim requests consumed without being filled must not move the liquidity counters.
// Under the old emission-time accounting this drifted deployed_liquidity down until withdrawals bricked
// on the Fixed18 underflow.
fun test_reclaim_without_fill_does_not_corrupt_accounting() {
    let mut dapp = deploy_with_adapters();

    dapp.tx_with_adapters!(|state, a_adapter, b_adapter, scenario| {
        let sam_coin = state.deposit(
            coin::mint_for_testing(1_000_000_000, scenario.ctx()),
            scenario.ctx(),
        );

        // Deploy 500M -> A and 300M -> B, leaving 200M idle.
        let from = vector[option::none(), option::none()];
        let to = vector[
            option::some(type_name::with_defining_ids<ProtocolA>()),
            option::some(type_name::with_defining_ids<ProtocolB>()),
        ];
        let mut deploy = state.rebalance(from, to, vector[500_000_000, 300_000_000], scenario.ctx());
        let bal_b = state.allocate_to_protocol(deploy.pop_back(), ProtocolB {});
        let bal_a = state.allocate_to_protocol(deploy.pop_back(), ProtocolA {});
        a_adapter.balance.join(bal_a);
        b_adapter.balance.join(bal_b);
        a_adapter.available = fixed18::u64_to_fixed18(500_000_000, 9);
        b_adapter.available = fixed18::u64_to_fixed18(300_000_000, 9);
        deploy.destroy_empty();

        assert_eq!(state.deployed_liquidity().to_u64(9), 800_000_000);
        assert_eq!(state.available_liquidity().to_u64(9), 200_000_000);

        // Emit protocol -> idle reclaims and consume each without filling it. The old accounting would
        // underflow deployed_liquidity after 8 rounds (800M / 100M); now each empty reclaim is a no-op.
        let mut i = 0;
        while (i < 50) {
            let mut reclaims = state.rebalance(
                vector[option::some(type_name::with_defining_ids<ProtocolA>())],
                vector[option::none()],
                vector[100_000_000],
                scenario.ctx(),
            );
            state.reclaim_from_protocol(reclaims.pop_back());
            reclaims.destroy_empty();
            i = i + 1;
        };

        // Counters untouched: nothing actually left the protocols.
        assert_eq!(state.deployed_liquidity().to_u64(9), 800_000_000);
        assert_eq!(state.available_liquidity().to_u64(9), 200_000_000);

        // A full withdraw still succeeds and drains both protocols.
        let mut ptr = ptr::request<BTC>();
        let registry = state.mut_registry();
        registry.approve_request(
            &mut ptr,
            ProtocolA {},
            a_adapter.available,
            fixed18::u64_to_fixed18(1_000_000_000_000, 9),
            fixed18::zero(),
            balance::zero(),
        );
        registry.approve_request(
            &mut ptr,
            ProtocolB {},
            b_adapter.available,
            fixed18::u64_to_fixed18(1_000_000_000_000, 9),
            fixed18::zero(),
            balance::zero(),
        );
        let liquidity = state.consume_protocol_earnings(ptr);

        let (mut coin, mut requests, reclaims) = state.withdraw(sam_coin, liquidity, scenario.ctx());
        reclaims.destroy_empty();

        while (!requests.is_empty()) {
            let mut req = requests.pop_back();
            let amt = req.get_coin_amount();
            if (req.get_witness() == type_name::with_defining_ids<ProtocolA>()) {
                req.fill(a_adapter.balance.split(amt), ProtocolA {});
            } else {
                req.fill(b_adapter.balance.split(amt), ProtocolB {});
            };
            coin.join(state.consume_withdraw(req, scenario.ctx()));
        };
        requests.destroy_empty();

        assert_eq!(coin.value(), 1_000_000_000);
        assert_eq!(state.total_coin_in(), 0);
        assert_eq!(state.deployed_liquidity().to_u64(9), 0);

        coin.destroy_for_testing();
    });

    dapp.end_with_adapters();
}

#[test, expected_failure(abort_code = errors::EProtocolStillFunded, location = sam::state_inner)]
// Removing a protocol that still reports withdrawable liquidity must abort: it would otherwise fall out
// of every approval snapshot and strand those funds outside the registry.
fun test_unregister_funded_protocol_aborts() {
    let mut dapp = deploy_with_adapters();

    dapp.tx_with_adapters!(|state, a_adapter, _b_adapter, scenario| {
        let sam_coin = state.deposit(
            coin::mint_for_testing(1_000_000_000, scenario.ctx()),
            scenario.ctx(),
        );
        sam_coin.burn_for_testing();

        // Deploy 500M into A so it holds withdrawable liquidity.
        let from = vector[option::none()];
        let to = vector[option::some(type_name::with_defining_ids<ProtocolA>())];
        let mut deploy = state.rebalance(from, to, vector[500_000_000], scenario.ctx());
        a_adapter.balance.join(state.allocate_to_protocol(deploy.pop_back(), ProtocolA {}));
        a_adapter.available = fixed18::u64_to_fixed18(500_000_000, 9);
        deploy.destroy_empty();

        let mut ptr = ptr::request<BTC>();
        let registry = state.mut_registry();
        registry.approve_request(&mut ptr, ProtocolA {}, a_adapter.available, fixed18::u64_to_fixed18(1_000_000_000_000, 9), fixed18::zero(), balance::zero());
        registry.approve_request(&mut ptr, ProtocolB {}, fixed18::zero(), fixed18::u64_to_fixed18(1_000_000_000_000, 9), fixed18::zero(), balance::zero());

        // A still holds 500M -> abort.
        state.unregister_protocol<BTC, SAM_BTC, ProtocolA>(ptr);
    });

    dapp.end_with_adapters();
}

#[test]
// A protocol reporting zero available liquidity can be unregistered; it leaves the registry cleanly.
fun test_unregister_empty_protocol_succeeds() {
    let mut dapp = deploy_with_adapters();

    dapp.tx_with_adapters!(|state, _a_adapter, _b_adapter, scenario| {
        let sam_coin = state.deposit(
            coin::mint_for_testing(1_000_000_000, scenario.ctx()),
            scenario.ctx(),
        );
        sam_coin.burn_for_testing();

        // Nothing deployed: A reports zero available.
        let mut ptr = ptr::request<BTC>();
        let registry = state.mut_registry();
        registry.approve_request(&mut ptr, ProtocolA {}, fixed18::zero(), fixed18::u64_to_fixed18(1_000_000_000_000, 9), fixed18::zero(), balance::zero());
        registry.approve_request(&mut ptr, ProtocolB {}, fixed18::zero(), fixed18::u64_to_fixed18(1_000_000_000_000, 9), fixed18::zero(), balance::zero());

        assert_eq!(state.get_registry().length(), 2);
        state.unregister_protocol<BTC, SAM_BTC, ProtocolA>(ptr);
        assert_eq!(state.get_registry().length(), 1);
        assert_eq!(state.get_registry().contains<ProtocolB>(), true);
        assert_eq!(state.get_registry().contains<ProtocolA>(), false);
    });

    dapp.end_with_adapters();
}

#[test, expected_failure(abort_code = errors::ERebalanceSameProtocol, location = sam::state_inner)]
// A move whose source and sink are the same protocol moves nothing while still paying the protocol's
// withdraw/deposit rounding; the rebalance must reject it.
fun test_rebalance_same_protocol_aborts() {
    let mut dapp = deploy_with_adapters();

    dapp.tx_with_adapters!(|state, _a_adapter, _b_adapter, scenario| {
        let witness = option::some(type_name::with_defining_ids<ProtocolA>());
        let requests = state.rebalance(
            vector[witness],
            vector[witness],
            vector[1_000_000],
            scenario.ctx(),
        );
        requests.destroy_empty();
    });

    dapp.end_with_adapters();
}

macro fun tx($dapp: &mut Dapp, $f: |&SamStateV1<BTC, SAM_BTC>, &Scenario|) {
    let dapp = $dapp;

    let state = dapp.state.extract();
    let scenario = dapp.scenario.extract();

    $f(&state, &scenario);

    dapp.state.fill(state);
    dapp.scenario.fill(scenario);
}

fun deploy(): Dapp {
    let mut scenario = ts::begin(ADMIN);

    let (currency, treasury_cap, metadata_cap) = sam_btc::new_currency_for_test(scenario.ctx());

    let state = state_inner::new<BTC, SAM_BTC>(treasury_cap, &currency, scenario.ctx());

    destroy(currency);
    destroy(metadata_cap);

    Dapp {
        scenario: option::some(scenario),
        state: option::some(state),
    }
}

fun end(dapp: Dapp) {
    destroy(dapp);
}

macro fun tx_with_adapters(
    $dapp: &mut DappWithAdapters,
    $f: |
        &mut SamStateV1<BTC, SAM_BTC>,
        &mut ProtocolAAdapter,
        &mut ProtocolBAdapter,
        &mut Scenario,
    |,
) {
    let dapp = $dapp;

    let mut state = dapp.state.extract();
    let mut scenario = dapp.scenario.extract();
    let mut protocol_a_adapter = dapp.protocol_a_adapter.extract();
    let mut protocol_b_adapter = dapp.protocol_b_adapter.extract();

    $f(&mut state, &mut protocol_a_adapter, &mut protocol_b_adapter, &mut scenario);

    dapp.state.fill(state);
    dapp.scenario.fill(scenario);
    dapp.protocol_a_adapter.fill(protocol_a_adapter);
    dapp.protocol_b_adapter.fill(protocol_b_adapter);
}

fun deploy_with_adapters(): DappWithAdapters {
    let mut scenario = ts::begin(ADMIN);

    let (currency, treasury_cap, metadata_cap) = sam_btc::new_currency_for_test(scenario.ctx());

    let mut state = state_inner::new<BTC, SAM_BTC>(treasury_cap, &currency, scenario.ctx());

    destroy(currency);
    destroy(metadata_cap);

    state.mut_registry().add<ProtocolA>();
    state.mut_registry().add<ProtocolB>();

    let protocol_a_adapter = ProtocolAAdapter {
        id: object::new(scenario.ctx()),
        balance: balance::zero(),
        apr: fixed18::zero(),
        available: fixed18::zero(),
    };

    let protocol_b_adapter = ProtocolBAdapter {
        id: object::new(scenario.ctx()),
        balance: balance::zero(),
        apr: fixed18::zero(),
        available: fixed18::zero(),
    };

    DappWithAdapters {
        scenario: option::some(scenario),
        state: option::some(state),
        protocol_a_adapter: option::some(protocol_a_adapter),
        protocol_b_adapter: option::some(protocol_b_adapter),
    }
}

fun end_with_adapters(dapp: DappWithAdapters) {
    destroy(dapp);
}
