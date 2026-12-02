import kr.dogfoot.hwplib.object.HWPFile;
import kr.dogfoot.hwplib.object.bodytext.Section;
import kr.dogfoot.hwplib.object.bodytext.paragraph.*;
import kr.dogfoot.hwplib.object.bodytext.paragraph.text.*;
import kr.dogfoot.hwplib.object.bodytext.control.*;
import kr.dogfoot.hwplib.object.bodytext.control.table.*;
import kr.dogfoot.hwplib.object.bodytext.control.gso.*;
import kr.dogfoot.hwplib.object.bodytext.control.gso.shapecomponent.*;
import kr.dogfoot.hwplib.object.bodytext.control.gso.shapecomponent.lineinfo.*;
import kr.dogfoot.hwplib.object.bodytext.control.gso.shapecomponent.shadowinfo.*;
import kr.dogfoot.hwplib.object.docinfo.borderfill.fillinfo.*;
import kr.dogfoot.hwplib.object.bodytext.control.gso.shapecomponenteach.*;
import kr.dogfoot.hwplib.object.bodytext.control.ctrlheader.*;
import kr.dogfoot.hwplib.object.bodytext.control.ctrlheader.gso.*;
import kr.dogfoot.hwplib.object.docinfo.*;
import kr.dogfoot.hwplib.object.docinfo.bindata.*;
import kr.dogfoot.hwplib.object.docinfo.borderfill.*;
import kr.dogfoot.hwplib.object.bodytext.control.ctrlheader.sectiondefine.TextDirection;
import kr.dogfoot.hwplib.object.bodytext.control.gso.textbox.LineChange;
import kr.dogfoot.hwplib.object.bodytext.control.gso.textbox.TextVerticalAlignment;
import kr.dogfoot.hwplib.object.etc.*;
import kr.dogfoot.hwplib.reader.HWPReader;
import kr.dogfoot.hwplib.writer.HWPWriter;
import java.nio.file.*;
import java.util.*;

/** 블록 기반 HWP 문서 — 본문 전면 재작성 + 본문 흐름에 그림 삽입.
 *
 *  java BlockDocumentFill <form.hwp> <blocks.txt> <out.hwp>
 *
 *  blocks.txt (탭 구분, build.py 가 생성):
 *    T <문항 제목>              문항 제목 문단
 *    S <소제목>                 □ 절 소제목
 *    P <본문>                   ○ / - 개조식 본문
 *    B                          빈 문단
 *    F <png> <폭mm> <높이mm>     그림 (테두리 없는 1×1 표 안의 이미지)
 *    C <캡션>                   그림 캡션
 *
 *  원본 문단 0 은 구역정의·단정의 컨트롤을 들고 있어 반드시 남긴다.
 *  서식은 원본 양식 것만 쓴다 — 글자모양·문단모양을 새로 만들지 않는다.
 *  추가되는 것은 그림 상자용 무테 borderFill 하나뿐이다.
 */
public class BlockDocumentFill {
    static HWPFile hwp;
    static int instSeq = 0x6b000001, zOrder = 100;
    // 서식은 전부 원본 양식 것만 쓴다 — 새 글자모양·문단모양을 만들지 않는다.
    static final int PS_TITLE = 0;    // 문항 제목 (원본 전 문항 공통)
    static final int PS_BODY  = 23;   // 본문
    static final int PS_CENTER = 20;  // 가운데 정렬 (원본 '이름' 줄) — 그림·캡션에 사용
    static final int CS = 7;          // 본문 글자모양 (원본 전 문단 공통)
    static int bfNone;

    public static void main(String[] a) throws Exception {
        hwp = HWPReader.fromFile(a[0]);
        Section sec = hwp.getBodyText().getSectionList().get(0);

        bfNone = borderFillNone();

        List<String[]> blocks = new ArrayList<>();
        for (String ln : Files.readAllLines(Paths.get(a[1]))) {
            if (ln.isEmpty()) continue;
            blocks.add(ln.split("\t", -1));
        }

        // 문항 제목 문단은 새로 만들지 않고 원본 것을 그대로 옮겨 쓴다.
        // 형광펜은 글자모양이 아니라 문단의 영역 태그(RangeTag)에 들어 있어, 다시 쓰면 날아간다.
        Map<String, Paragraph> titles = new HashMap<>();
        for (Paragraph p : sec.getParagraphs())
            if (p.getText() != null) titles.put(norm(p.getText().getNormalString(0)), p);

        // 문단 0 은 구역정의·단정의 컨트롤과 그 짝이 되는 제어문자를 들고 있다 — 무접촉.

        while (sec.getParagraphCount() > 1) sec.deleteParagraph(sec.getParagraphCount() - 1);
        sec.getParagraph(0).getHeader().setLastInList(false);

        int figures = 0, reused = 0;
        for (int i = 0; i < blocks.size(); i++) {
            String[] b = blocks.get(i);

            if (b[0].equals("T")) {                      // 문항 제목 — 원본 문단 재사용
                Paragraph orig = titles.get(norm(b[1]));
                if (orig == null) throw new IllegalStateException("양식에 없는 문항 제목: " + b[1]);
                sec.insertParagraph(sec.getParagraphCount(), orig);
                // 원본에서의 줄 배치 정보는 지운다 — 남기면 그 자리로 밀려 쪽이 엉킨다.
                // 형광펜은 RangeTag 라 lineSeg 와 무관하게 살아남는다.
                orig.deleteLineSeg(); orig.getHeader().setLineAlignCount(0);
                orig.getHeader().setLastInList(i == blocks.size() - 1);
                reused++;
                continue;
            }

            Paragraph p = sec.addNewParagraph();
            p.getHeader().setStyleId((short) 0); p.createCharShape();
            switch (b[0]) {
                case "S", "P" -> setText(p, b[1], PS_BODY, CS);
                case "B" -> setText(p, "", PS_BODY, CS);
                case "C" -> setText(p, b[1], PS_CENTER, CS);
                case "F" -> {
                    figureBox(p, PS_CENTER, b[1], Integer.parseInt(b[2]), Integer.parseInt(b[3]));
                    figures++;
                }
                default -> throw new IllegalArgumentException("알 수 없는 블록: " + b[0]);
            }
            p.getHeader().setLastInList(i == blocks.size() - 1);
        }

        HWPWriter.toFile(hwp, a[2]);
        System.out.println("written " + a[2]
            + "  문단=" + sec.getParagraphCount()
            + "  원본 제목 재사용=" + reused
            + "  그림=" + hwp.getBinData().getEmbeddedBinaryDataList().size()
            + "(마커 " + figures + ")");
    }

    static String norm(String s) { return s.replaceAll("\\s+", ""); }

    /** 텍스트 교체 후 lineseg 는 반드시 지운다 — 남기면 윈도우 한글에서 줄이 겹친다 (tools/README 규칙 2). */
    static void setText(Paragraph p, String text, int ps, int cs) throws Exception {
        p.deleteText(); p.createText();
        ParaText pt = p.getText();
        String[] lines = text.split("\n", -1);
        for (int i = 0; i < lines.length; i++) {
            if (i > 0) pt.getCharList().add(new HWPCharControlChar(10));
            pt.addString(lines[i]);
        }
        long units = 0; for (HWPChar ch : pt.getCharList()) units += ch.getCharSize();
        p.getHeader().setCharacterCount(units);
        if (p.getCharShape() == null) p.createCharShape();
        p.getCharShape().getPositonShapeIdPairList().clear();
        p.getCharShape().addParaCharShape(0, cs);
        p.getHeader().setCharShapeCount(1);
        p.getHeader().setParaShapeId(ps);
        p.deleteLineSeg(); p.getHeader().setLineAlignCount(0);
        if (p.getControlList() != null) p.getControlList().clear();
    }

    static int borderFillNone() {
        BorderFill bf = hwp.getDocInfo().addNewBorderFill();
        bf.getProperty().set3DEffect(false); bf.getProperty().setShadowEffect(false);
        bf.getProperty().setSlashDiagonalShape(SlashDiagonalShape.None);
        bf.getProperty().setBackSlashDiagonalShape(BackSlashDiagonalShape.None);
        for (EachBorder eb : new EachBorder[]{bf.getLeftBorder(), bf.getRightBorder(), bf.getTopBorder(), bf.getBottomBorder()}) {
            eb.setType(BorderType.None); eb.setThickness(BorderThickness.MM0_12); eb.getColor().setValue(0x00808080);
        }
        bf.getDiagonalBorder().setType(BorderType.None);
        bf.getDiagonalBorder().setThickness(BorderThickness.MM0_12);
        bf.getDiagonalBorder().getColor().setValue(0);
        bf.getFillInfo().getType().setPatternFill(true); bf.getFillInfo().createPatternFill();
        PatternFill pf = bf.getFillInfo().getPatternFill();
        pf.setPatternType(PatternType.None); pf.getBackColor().setValue(-1); pf.getPatternColor().setValue(0);
        return hwp.getDocInfo().getBorderFillList().size();
    }

    static long mm(double v) { return (long) (v * 72000.0 / 254.0 + 0.5); }
    static int fromMM(int v) { return v == 0 ? 1 : (int) ((double) v * 72000.0 / 254.0 + 0.5); }

    /** 그림 = 테두리 없는 1×1 표 안에 이미지 단독.
     *  문단에 직접 넣은 GSO 이미지는 렌더러가 높이 0 으로 그린 전적이 있어 쓰지 않는다. */
    static void figureBox(Paragraph p, int ps, String img, int wMM, int hMM) throws Exception {
        ControlTable t = hostTable(p, ps, wMM + 3, hMM + 1.5);
        t.getTable().setBorderFillId(bfNone);
        Row row = t.addNewRow();
        Cell cell = newCell(row, wMM + 3, hMM + 1.5);
        Paragraph cp = cell.getParagraphList().addNewParagraph();
        cp.getHeader().setParaShapeId(PS_CENTER); cp.getHeader().setStyleId((short) 0);
        insertImage(cp, img, wMM, hMM);
        cp.getHeader().setLastInList(true);
    }

    /** 문단 p 에 '글자처럼 취급' 1×1 표 컨트롤을 만든다. */
    static ControlTable hostTable(Paragraph p, int ps, double wMM, double hMM) throws Exception {
        p.deleteText(); p.createText();
        p.getText().addExtendCharForTable();
        long units = 0; for (HWPChar ch : p.getText().getCharList()) units += ch.getCharSize();
        p.getHeader().setCharacterCount(units);
        if (p.getCharShape() == null) p.createCharShape();
        p.getCharShape().getPositonShapeIdPairList().clear();
        p.getCharShape().addParaCharShape(0, CS);
        p.getHeader().setCharShapeCount(1);
        p.getHeader().setParaShapeId(ps);
        p.deleteLineSeg(); p.getHeader().setLineAlignCount(0);

        ControlTable t = (ControlTable) p.addNewControl(ControlType.Table);
        CtrlHeaderGso h = t.getHeader();
        h.getProperty().setLikeWord(true); h.getProperty().setApplyLineSpace(false);
        h.getProperty().setVertRelTo(VertRelTo.Para); h.getProperty().setVertRelativeArrange(RelativeArrange.TopOrLeft);
        h.getProperty().setHorzRelTo(HorzRelTo.Para); h.getProperty().setHorzRelativeArrange(RelativeArrange.TopOrLeft);
        h.getProperty().setVertRelToParaLimit(false); h.getProperty().setAllowOverlap(false);
        h.getProperty().setWidthCriterion(WidthCriterion.Absolute); h.getProperty().setHeightCriterion(HeightCriterion.Absolute);
        h.getProperty().setProtectSize(false); h.getProperty().setTextFlowMethod(TextFlowMethod.FitWithText);
        h.getProperty().setTextHorzArrange(TextHorzArrange.BothSides); h.getProperty().setObjectNumberSort(ObjectNumberSort.Table);
        h.setxOffset(0); h.setyOffset(0); h.setWidth(mm(wMM)); h.setHeight(mm(hMM)); h.setzOrder(zOrder++);
        h.setOutterMarginLeft(0); h.setOutterMarginRight(0);
        h.setOutterMarginTop((int) mm(1)); h.setOutterMarginBottom((int) mm(1));
        h.setInstanceId(instSeq++);

        Table tr = t.getTable();
        tr.getProperty().setDivideAtPageBoundary(DivideAtPageBoundary.NoDivide);
        tr.getProperty().setAutoRepeatTitleRow(false);
        tr.setRowCount(1); tr.setColumnCount(1); tr.setCellSpacing(0);
        tr.setLeftInnerMargin(0); tr.setRightInnerMargin(0);
        tr.setTopInnerMargin(0); tr.setBottomInnerMargin(0);
        tr.setBorderFillId(bfNone);
        tr.getCellCountOfRowList().add(1);
        return t;
    }

    static Cell newCell(Row row, double wMM, double hMM) {
        Cell cell = row.addNewCell();
        ListHeaderForCell lh = cell.getListHeader();
        lh.setParaCount(1);
        lh.getProperty().setTextDirection(TextDirection.Horizontal);
        lh.getProperty().setLineChange(LineChange.Normal);
        lh.getProperty().setTextVerticalAlignment(TextVerticalAlignment.Center);
        lh.getProperty().setProtectCell(false); lh.getProperty().setEditableAtFormMode(false);
        lh.setColIndex(0); lh.setRowIndex(0); lh.setColSpan(1); lh.setRowSpan(1);
        lh.setWidth(mm(wMM)); lh.setHeight(mm(hMM));
        lh.setLeftMargin(0); lh.setRightMargin(0); lh.setTopMargin(0); lh.setBottomMargin(0);
        lh.setBorderFillId(bfNone); lh.setTextWidth(mm(wMM)); lh.setFieldName("");
        return cell;
    }

    /** Insert.java(캠프, 윈도우 한글 통과)와 동일한 방식. */
    static void insertImage(Paragraph p, String imgPath, int wMM, int hMM) throws Exception {
        int streamIndex = hwp.getBinData().getEmbeddedBinaryDataList().size() + 1;
        String ext = imgPath.substring(imgPath.lastIndexOf('.') + 1).toLowerCase();
        String streamName = "BIN" + String.format("%04X", streamIndex) + "." + ext;
        byte[] bin = Files.readAllBytes(Paths.get(imgPath));
        hwp.getBinData().addNewEmbeddedBinaryData(streamName, bin, BinDataCompress.ByStorageDefault);
        BinData bd = new BinData();
        bd.getProperty().setType(BinDataType.Embedding);
        bd.getProperty().setCompress(BinDataCompress.ByStorageDefault);
        bd.getProperty().setState(BinDataState.NotAccess);
        bd.setBinDataID(streamIndex); bd.setExtensionForEmbedding(ext);
        hwp.getDocInfo().getBinDataList().add(bd);
        int binDataID = hwp.getDocInfo().getBinDataList().size();

        p.deleteText(); p.createText();
        ParaText pt = p.getText();
        pt.addExtendCharForGSO();
        ControlRectangle rect = (ControlRectangle) p.addNewGsoControl(GsoControlType.Rectangle);
        long units = 0; for (HWPChar ch : pt.getCharList()) units += ch.getCharSize();
        p.getHeader().setCharacterCount(units);
        if (p.getCharShape() == null) p.createCharShape();
        p.getCharShape().getPositonShapeIdPairList().clear();
        p.getCharShape().addParaCharShape(0, CS);
        p.getHeader().setCharShapeCount(1);
        p.deleteLineSeg(); p.getHeader().setLineAlignCount(0);

        CtrlHeaderGso hdr = rect.getHeader();
        GsoHeaderProperty prop = hdr.getProperty();
        prop.setLikeWord(true); prop.setApplyLineSpace(false);
        prop.setVertRelTo(VertRelTo.Para); prop.setVertRelativeArrange(RelativeArrange.TopOrLeft);
        prop.setHorzRelTo(HorzRelTo.Para); prop.setHorzRelativeArrange(RelativeArrange.TopOrLeft);
        prop.setVertRelToParaLimit(true); prop.setAllowOverlap(false);
        prop.setWidthCriterion(WidthCriterion.Absolute); prop.setHeightCriterion(HeightCriterion.Absolute);
        prop.setProtectSize(false); prop.setTextFlowMethod(TextFlowMethod.FitWithText);
        prop.setTextHorzArrange(TextHorzArrange.BothSides); prop.setObjectNumberSort(ObjectNumberSort.Figure);
        hdr.setxOffset(fromMM(0)); hdr.setyOffset(fromMM(0));
        hdr.setWidth(fromMM(wMM)); hdr.setHeight(fromMM(hMM));
        hdr.setzOrder(0);
        hdr.setOutterMarginLeft(0); hdr.setOutterMarginRight(0);
        hdr.setOutterMarginTop(0); hdr.setOutterMarginBottom(0);
        hdr.setInstanceId(instSeq++);
        hdr.setPreventPageDivide(false);
        hdr.getExplanation().setBytes(null);

        ShapeComponentNormal sc = (ShapeComponentNormal) rect.getShapeComponent();
        sc.setOffsetX(0); sc.setOffsetY(0); sc.setGroupingCount(0); sc.setLocalFileVersion(1);
        sc.setWidthAtCreate(fromMM(wMM)); sc.setHeightAtCreate(fromMM(hMM));
        sc.setWidthAtCurrent(fromMM(wMM)); sc.setHeightAtCurrent(fromMM(hMM));
        sc.setRotateAngle(0); sc.setRotateXCenter(fromMM(wMM / 2)); sc.setRotateYCenter(fromMM(hMM / 2));
        sc.createLineInfo();
        LineInfo li = sc.getLineInfo();
        li.getProperty().setLineEndShape(LineEndShape.Flat);
        li.getProperty().setStartArrowShape(LineArrowShape.None); li.getProperty().setStartArrowSize(LineArrowSize.MiddleMiddle);
        li.getProperty().setEndArrowShape(LineArrowShape.None); li.getProperty().setEndArrowSize(LineArrowSize.MiddleMiddle);
        li.getProperty().setFillStartArrow(true); li.getProperty().setFillEndArrow(true);
        li.getProperty().setLineType(LineType.None);
        li.setOutlineStyle(OutlineStyle.Normal); li.setThickness(0); li.getColor().setValue(0);
        sc.createFillInfo();
        FillInfo fi = sc.getFillInfo();
        fi.getType().setPatternFill(false); fi.getType().setImageFill(true); fi.getType().setGradientFill(false);
        fi.createImageFill();
        ImageFill imgF = fi.getImageFill();
        imgF.setImageFillType(ImageFillType.FitSize);
        imgF.getPictureInfo().setBrightness((byte) 0); imgF.getPictureInfo().setContrast((byte) 0);
        imgF.getPictureInfo().setEffect(PictureEffect.RealPicture);
        imgF.getPictureInfo().setBinItemID(binDataID);
        sc.createShadowInfo();
        ShadowInfo si = sc.getShadowInfo();
        si.setType(ShadowType.None); si.getColor().setValue(0xc4c4c4);
        si.setOffsetX(283); si.setOffsetY(283); si.setTransparent((short) 0);
        sc.setMatrixsNormal();
        ShapeComponentRectangle scr = rect.getShapeComponentRectangle();
        scr.setRoundRate((byte) 0);
        scr.setX1(0); scr.setY1(0); scr.setX2(fromMM(wMM)); scr.setY2(0);
        scr.setX3(fromMM(wMM)); scr.setY3(fromMM(hMM)); scr.setX4(0); scr.setY4(fromMM(hMM));
    }
}
