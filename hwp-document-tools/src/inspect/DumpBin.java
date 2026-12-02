import kr.dogfoot.hwplib.object.HWPFile;
import kr.dogfoot.hwplib.object.bindata.EmbeddedBinaryData;
import kr.dogfoot.hwplib.object.docinfo.BinData;
import kr.dogfoot.hwplib.reader.HWPReader;
import java.nio.file.*;
public class DumpBin {
    public static void main(String[] a) throws Exception {
        HWPFile hwp = HWPReader.fromFile(a[0]);
        var fh = hwp.getFileHeader();
        System.out.println("압축=" + fh.isCompressed()
           );
        int i = 0;
        for (BinData bd : hwp.getDocInfo().getBinDataList())
            System.out.printf("  DocInfo BinData[%d] id=%d type=%s compress=%s ext=%s%n",
                i++, bd.getBinDataID(), bd.getProperty().getType(),
                bd.getProperty().getCompress(), bd.getExtensionForEmbedding());
        i = 0;
        for (EmbeddedBinaryData e : hwp.getBinData().getEmbeddedBinaryDataList()) {
            byte[] d = e.getData();
            boolean png = d.length > 8 && (d[0]&0xFF)==0x89 && d[1]=='P' && d[2]=='N' && d[3]=='G';
            System.out.printf("  stream[%d] %s %d bytes  PNG서명=%s%n", i++, e.getName(), d.length, png);
            if (a.length > 1) Files.write(Paths.get(a[1], "out_" + e.getName()), d);
        }
    }
}
