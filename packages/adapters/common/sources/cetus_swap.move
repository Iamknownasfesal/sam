// Copyright (c) 2026 Fesal
// SPDX-License-Identifier: LicenseRef-SAM-1.0

/// Exact-in Cetus swap helpers shared by the adapter packages (which cannot share one package, so
/// these are `public`; they only operate on caller-supplied balances and hold no state of their own).
///
/// The plain `swap_*` functions swap the whole of an input balance on one pool. The `buffered_swap_*`
/// variants wrap them in the reward-buffer pattern: accumulate the incoming balance in the caller's
/// per-coin buffer, swap the WHOLE buffer only once it crosses `floor` (below it a swap rounds its
/// output to zero, so the value stays buffered to compound into the next harvest rather than being
/// lost), and re-buffer whatever the exact-in swap did not consume.
module sam_adapter_common::cetus_swap;

use cetus_clmm::{config::GlobalConfig, pool::{Self, Pool as CetusPool}, tick_math};
use sam_adapter_common::reward_buffer;
use sui::{balance::{Self, Balance}, clock::Clock};

// === Public Functions ===

/// Exact-in swap of the whole of `input` from A to B on `pool` (a2b). Returns the B output; any A not
/// consumed by the swap is joined back into `input` for the caller to handle.
public fun swap_a_to_b<A, B>(
    global_config: &GlobalConfig,
    pool: &mut CetusPool<A, B>,
    input: &mut Balance<A>,
    clock: &Clock,
): Balance<B> {
    let (recv_a, recv_b, receipt) = pool::flash_swap<A, B>(
        global_config,
        pool,
        true,
        true,
        input.value(),
        tick_math::min_sqrt_price(),
        clock,
    );
    pool::repay_flash_swap<A, B>(
        global_config,
        pool,
        input.split(pool::swap_pay_amount(&receipt)),
        balance::zero<B>(),
        receipt,
    );
    input.join(recv_a);
    recv_b
}

/// Exact-in swap of the whole of `input` from B to A on `pool` (b2a). Returns the A output; any B not
/// consumed by the swap is joined back into `input` for the caller to handle.
public fun swap_b_to_a<A, B>(
    global_config: &GlobalConfig,
    pool: &mut CetusPool<A, B>,
    input: &mut Balance<B>,
    clock: &Clock,
): Balance<A> {
    let (recv_a, recv_b, receipt) = pool::flash_swap<A, B>(
        global_config,
        pool,
        false,
        true,
        input.value(),
        tick_math::max_sqrt_price(),
        clock,
    );
    pool::repay_flash_swap<A, B>(
        global_config,
        pool,
        balance::zero<A>(),
        input.split(pool::swap_pay_amount(&receipt)),
        receipt,
    );
    input.join(recv_b);
    recv_a
}

/// Buffer `incoming` A into `id`'s per-coin buffer; once the buffered total crosses `floor`, swap the
/// whole buffer A -> B and re-buffer any unconsumed A. Returns the B output (zero while buffering).
public fun buffered_swap_a_to_b<A, B>(
    id: &mut UID,
    incoming: Balance<A>,
    floor: u64,
    global_config: &GlobalConfig,
    pool: &mut CetusPool<A, B>,
    clock: &Clock,
): Balance<B> {
    // Keep buffering while below the floor (a sub-floor swap rounds its output to zero and Cetus aborts),
    // and short-circuit an empty buffer: a zero-value `flash_swap` aborts too, so without this guard a
    // `floor` of 0 (or a no-emission harvest) would brick the whole approve cycle.
    let buffered = reward_buffer::add<A>(id, incoming);
    if (buffered == 0 || buffered < floor) {
        return balance::zero<B>()
    };
    let mut input = reward_buffer::take<A>(id);
    let out = swap_a_to_b<A, B>(global_config, pool, &mut input, clock);
    reward_buffer::add<A>(id, input);
    out
}

/// Buffer `incoming` B into `id`'s per-coin buffer; once the buffered total crosses `floor`, swap the
/// whole buffer B -> A and re-buffer any unconsumed B. Returns the A output (zero while buffering).
public fun buffered_swap_b_to_a<A, B>(
    id: &mut UID,
    incoming: Balance<B>,
    floor: u64,
    global_config: &GlobalConfig,
    pool: &mut CetusPool<A, B>,
    clock: &Clock,
): Balance<A> {
    // Keep buffering while below the floor (a sub-floor swap rounds its output to zero and Cetus aborts),
    // and short-circuit an empty buffer: a zero-value `flash_swap` aborts too, so without this guard a
    // `floor` of 0 (or a no-emission harvest) would brick the whole approve cycle.
    let buffered = reward_buffer::add<B>(id, incoming);
    if (buffered == 0 || buffered < floor) {
        return balance::zero<A>()
    };
    let mut input = reward_buffer::take<B>(id);
    let out = swap_b_to_a<A, B>(global_config, pool, &mut input, clock);
    reward_buffer::add<B>(id, input);
    out
}
