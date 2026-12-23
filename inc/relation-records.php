<?php
/**
 * 投稿オブジェクト / 関連のフィールドで選んだ記事を、検索の結果に入れる形にする。
 *
 * 検索のエンドポイントは誰でも読めるので、投稿オブジェクト（WP_Post）をそのまま返すと、
 * 下書きや予約投稿の本文まで見えてしまう。通常の投稿の一覧と同じく、公開済みの記事だけを、
 * 表示に使う項目にして返す（下書き・予約投稿・パスワード保護の記事は出さない）。
 */

if (!defined('ABSPATH')) exit;

//画像の情報。予約投稿の画像は REST のメディアから取れないことがあるので、ここで入れる
function itmar_relation_media($media_id)
{
	$media_id = (int) $media_id;
	$full     = $media_id ? wp_get_attachment_image_src($media_id, 'full') : false;
	if (!$full) return 0;

	$sizes = array();
	foreach (array('thumbnail', 'medium', 'medium_large', 'large', 'full') as $name) {
		$src = wp_get_attachment_image_src($media_id, $name);
		if ($src) {
			$sizes[$name] = array('source_url' => $src[0], 'width' => $src[1], 'height' => $src[2]);
		}
	}

	return array(
		'id'            => $media_id,
		'source_url'    => $full[0],
		'alt_text'      => (string) get_post_meta($media_id, '_wp_attachment_image_alt', true),
		'media_details' => array('width' => $full[1], 'height' => $full[2], 'sizes' => $sizes),
	);
}

/**
 * 選んだ順に、記事の一覧を返す。
 *
 * @param array  $values 記事の ID か WP_Post の一覧
 * @param string $lang   表示言語（多言語でなければ空）
 */
function itmar_relation_records($values, $lang = '')
{
	$lang    = strtoupper((string) $lang);
	$is_ja   = ($lang === '' || $lang === 'JP');
	$records = array();

	foreach ((array) $values as $value) {
		$source_id = $value instanceof WP_Post ? $value->ID : (int) $value;
		$status    = $source_id ? get_post_status($source_id) : false;
		if ($status !== 'publish' || post_password_required($source_id)) continue;

		//表示言語の、公開された翻訳があれば差し替える
		$id = $source_id;
		if (!$is_ja && function_exists('sl_trans_get_translations')) {
			$map = sl_trans_get_translations($source_id);
			if (isset($map[$lang]) && get_post_status($map[$lang]) === 'publish') {
				$id = (int) $map[$lang];
			}
		}

		$date  = date_create((string) get_post_field('post_date', $source_id));

		$records[] = array(
			'itmar_relation' => true,
			'id'             => $id,
			'status'         => $status,
			'menu_order'     => (int) get_post_field('menu_order', $source_id),
			'date'           => $date ? $date->format('Y-m-d\TH:i:s') : '',
			'rest_base'      => itmar_relation_rest_base($id),
			'title'          => array('rendered' => get_the_title($id)),
			'excerpt'        => array('rendered' => wp_kses_post(wpautop(get_the_excerpt($id)))),
			'link'           => get_permalink($id),
			'featured_media' => itmar_relation_media(get_post_thumbnail_id(has_post_thumbnail($id) ? $id : $source_id)),
		) + itmar_relation_details($id);
	}

	return $records;
}

//投稿タイプの REST のパス（本文は、表示するときに REST から取る）
function itmar_relation_rest_base($post_id)
{
	$type = get_post_type_object(get_post_type($post_id));
	return $type && $type->show_in_rest ? ($type->rest_base ?: $type->name) : '';
}

//公開済みの記事の、カスタムフィールド・公開メタ・分類
function itmar_relation_details($post_id)
{
	$details = array('acf' => array(), 'meta' => array());

	$objects = function_exists('get_field_objects') ? get_field_objects($post_id) : false;
	foreach ((array) $objects as $name => $field) {
		//ほかの記事を指すフィールドは、たどらない（下書きの本文を出さない・繰り返さない）
		if (!$name || !isset($field['type']) || in_array($field['type'], array('post_object', 'relationship'), true)) continue;
		$details['acf'][$name] = $field['type'] === 'image'
			? itmar_relation_media(get_post_meta($post_id, $name, true))
			: itmar_relation_plain($field['value']);
	}

	foreach (get_registered_meta_keys('post', get_post_type($post_id)) + get_registered_meta_keys('post') as $key => $args) {
		if (!empty($args['show_in_rest']) && !is_protected_meta($key, 'post')) {
			$details['meta'][$key] = get_post_meta($post_id, $key, true);
		}
	}

	foreach (get_object_taxonomies(get_post_type($post_id), 'objects') as $taxonomy) {
		if (!$taxonomy->public) continue;
		$names = wp_get_post_terms($post_id, $taxonomy->name, array('fields' => 'names'));
		$details['tax_' . $taxonomy->name] = is_wp_error($names) ? '' : html_entity_decode(implode(', ', $names), ENT_QUOTES, 'UTF-8');
	}

	return $details;
}

//グループやリピーターの中の WP_Post は取り除く
function itmar_relation_plain($value)
{
	if ($value instanceof WP_Post) return null;
	return is_array($value) ? array_map('itmar_relation_plain', $value) : $value;
}

//投稿オブジェクトのフィールドが指す投稿タイプ（エディターの項目選択で使う）
add_action('rest_api_init', function () {
	register_rest_route('itmar-rest-api/v1', '/relation-field', array(
		'methods'             => 'GET',
		'permission_callback' => function () {
			return current_user_can('edit_posts');
		},
		'callback'            => function (WP_REST_Request $request) {
			$field = function_exists('acf_get_field') ? acf_get_field(sanitize_key($request['name'])) : false;
			$types = $field && in_array($field['type'], array('post_object', 'relationship'), true) ? array_values((array) $field['post_type']) : array();
			$type  = $types ? get_post_type_object($types[0]) : null;
			if (!$type) {
				return new WP_Error('itmar_relation_field', __('Choose a post type in the settings of the post object field.', 'query-blocks'), array('status' => 404));
			}
			$taxonomies = array();
			foreach (get_object_taxonomies($type->name, 'objects') as $taxonomy) {
				if ($taxonomy->public) $taxonomies[] = array('slug' => $taxonomy->name, 'name' => $taxonomy->labels->name);
			}
			return array('slug' => $type->name, 'rest_base' => $type->rest_base ?: $type->name, 'taxonomies' => $taxonomies);
		},
	));
});

//値の中に残った WP_Post（グループやリピーターの中を含む）を、安全な形にする
function itmar_relation_sanitize($value, $lang)
{
	if ($value instanceof WP_Post) {
		//添付ファイル（画像フィールド）は、ファイルの情報だけにする
		if ($value->post_type === 'attachment') {
			return array('ID' => $value->ID, 'url' => wp_get_attachment_url($value->ID), 'alt' => (string) get_post_meta($value->ID, '_wp_attachment_image_alt', true));
		}
		$records = itmar_relation_records(array($value), $lang);
		return $records ? $records[0] : null;
	}
	if (!is_array($value)) return $value;

	$first = reset($value);
	if ($first instanceof WP_Post && $first->post_type !== 'attachment') {
		return itmar_relation_records($value, $lang);
	}
	foreach ($value as $key => $item) {
		$value[$key] = itmar_relation_sanitize($item, $lang);
	}
	return $value;
}

//投稿のカスタムフィールドの値（名前 => 値）を、検索の結果に入れる形にする
function itmar_relation_filter_fields($fields, $post_id, $lang)
{
	//翻訳した投稿に選択がなければ、元の投稿の選択を使う（選んだあとに翻訳へ写らないため）
	$source_id = (int) get_post_meta($post_id, '_sl_trans_source', true);

	foreach ($fields as $name => $value) {
		$field = function_exists('get_field_object') ? get_field_object($name, $post_id, false, false) : false;
		if (!$field && $source_id) {
			$field = get_field_object($name, $source_id, false, false);
		}
		//値の参照（_名前 のメタ）がない投稿は、名前からフィールドの定義を探す
		if (!$field && function_exists('acf_get_field')) {
			$field = acf_get_field($name);
		}
		//戻り値が ID のときも、記事の情報にする
		if ($field && in_array($field['type'], array('post_object', 'relationship'), true)) {
			$ids = array_filter((array) get_post_meta($post_id, $name, true));
			if (!$ids && $source_id) {
				$ids = array_filter((array) get_post_meta($source_id, $name, true));
			}
			$fields[$name] = itmar_relation_records($ids, $lang);
		} else {
			$fields[$name] = itmar_relation_sanitize($value, $lang);
		}
	}
	return $fields;
}
