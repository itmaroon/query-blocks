<?php
// WP-CLI only. Regression fixtures never replace the user's templates.
if (!defined('WP_CLI') || !WP_CLI || wp_get_environment_type() !== 'local') exit;
$action = $args[0] ?? 'setup';
if ($action === 'cleanup') {
    foreach (get_posts(['post_type'=>'itmar_showroom','post_status'=>'any','numberposts'=>-1,'meta_key'=>'_itmar_taxonomy_regression','meta_value'=>'1']) as $post) {
        wp_delete_post($post->ID, true);
    }
    return;
}
if ($action === 'hashes') {
    $hashes = [];
    foreach (['archive-itmar_showroom','single-itmar_showroom'] as $slug) {
        $posts = get_posts(['post_type'=>'wp_template','name'=>$slug,'post_status'=>'any','numberposts'=>1,'orderby'=>'modified']);
        if ($posts) $hashes[$slug] = hash('sha256', $posts[0]->post_content);
    }
    echo wp_json_encode($hashes);
    return;
}
$templates = get_posts(['post_type'=>'wp_template','name'=>'archive-itmar_showroom','post_status'=>'any','numberposts'=>1,'orderby'=>'modified']);
if (!$templates) WP_CLI::error('Archive template not found.');
$find = function ($blocks) use (&$find) {
    foreach ($blocks as $block) {
        if ($block['blockName'] === 'itmar/pickup-posts') return $block;
        $child = $find($block['innerBlocks'] ?? []);
        if ($child) return $child;
    }
    return null;
};
$pickup = $find(parse_blocks($templates[0]->post_content));
if (!$pickup) WP_CLI::error('Pickup not found.');
if (get_object_taxonomies('itmar_showroom')) WP_CLI::error('This fixture expects no showroom taxonomies.');
$term = get_terms(['taxonomy'=>'category','hide_empty'=>false,'number'=>1]);
if (is_wp_error($term) || !$term) WP_CLI::error('A category term is required.');
$fixtures = [];
foreach (['empty','valid'] as $kind) {
    $copy = $pickup;
    $copy['attrs']['pickupId'] = 'taxonomy_regression_' . $kind;
    $copy['attrs']['selectedSlug'] = $kind === 'empty' ? 'itmar_showroom' : 'post';
    $copy['attrs']['selectedRest'] = $kind === 'empty' ? 'showroom' : 'posts';
    $copy['attrs']['dispTaxonomies'] = $kind === 'empty' ? ['platform','kind'] : ['category'];
    $copy['attrs']['choiceTerms'] = $kind === 'empty'
        ? [['taxonomy'=>'platform','term'=>['id'=>1,'slug'=>'old','name'=>'Old']]]
        : [['taxonomy'=>'category','term'=>['id'=>$term[0]->term_id,'slug'=>$term[0]->slug,'name'=>$term[0]->name]]];
    // Keep the save() data attributes in sync; stale taxonomy child blocks are
    // deliberately retained, so this tests migration rather than block recovery.
    $html = new WP_HTML_Tag_Processor($copy['innerContent'][0]);
    if (!$html->next_tag(['class_name'=>'wp-block-itmar-pickup-posts'])) WP_CLI::error('Pickup root missing.');
    foreach (['pickupId'=>'data-pickup_id','selectedSlug'=>'data-selected_slug','selectedRest'=>'data-selected_rest'] as $key=>$attribute) {
        $html->set_attribute($attribute, $copy['attrs'][$key]);
    }
    $html->set_attribute('data-disp_taxonomies', wp_json_encode($copy['attrs']['dispTaxonomies']));
    $copy['innerContent'][0] = $html->get_updated_html();
    $id = wp_insert_post([
        'post_type'=>'itmar_showroom','post_status'=>'draft',
        'post_title'=>'Temporary taxonomy regression ' . $kind,
        'post_content'=>wp_slash(serialize_blocks([$copy])),
        'meta_input'=>['_itmar_taxonomy_regression'=>'1'],
    ], true);
    if (is_wp_error($id)) WP_CLI::error($id->get_error_message());
    $fixtures[$kind] = $id;
}
echo wp_json_encode(['fixtures'=>$fixtures,'termId'=>$term[0]->term_id]);
